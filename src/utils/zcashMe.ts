// Zcash.me Profile Verification — renderer-side client.
//
// Network calls run exclusively in the Electron main process via
// `zcashme:lookup` and `zcashme:avatar` IPC channels so:
//   - Mixnet Mode routes lookups through Nym (`native.mixnet_http_get`) and
//     fails closed when Nym is not ready (zero clearnet IP leaks).
//   - Production CSP (`connect-src 'self'`, `img-src 'self' data:`) stays intact.
//
// This module adds an in-memory TTL cache with in-flight deduplication,
// supports both ZNS aliases (`alice.zcash` / `alice.zec`) and slash handles
// (`/alice`), enforces defense-in-depth HTTPS/data-URI sanitization, and
// provides a pure verification-verdict evaluator comparing ZNS vs Zcash.me.

import { ipcRenderer } from "../electronBridge";
import { extractZnsName, isZnsAlias } from "./zns";

export type PrivacyTransport = "nym" | "clearnet";

export type ZcashMeLink = {
  platform: string;
  label: string;
  url: string;
};

export type ZcashMeProfile = {
  username: string;
  displayName: string | null;
  address: string | null;
  addressVerified: boolean;
  znsActive: boolean;
  lastVerifiedAt: string | null;
  bio: string | null;
  location: string | null;
  profileImageUrl: string | null;
  links: ZcashMeLink[];
};

export type ZcashMeLookupFailureReason =
  | "invalid-username"
  | "not-found"
  | "mixnet-not-ready"
  | "mixnet-error"
  | "network"
  | "parse-error";

export type ZcashMeLookupResult =
  | {
      ok: true;
      profile: ZcashMeProfile;
      transport: PrivacyTransport;
      cached?: boolean;
      fetchedAt: number;
    }
  | {
      ok: false;
      reason: ZcashMeLookupFailureReason;
      transport: PrivacyTransport;
      detail?: string;
    };

export type VerificationVerdict =
  | {
      status: "verified-match";
      profile: ZcashMeProfile;
      transport: PrivacyTransport;
      /** True when a ZNS address was supplied and matched `profile.address` identically. */
      znsMatched: boolean;
    }
  | {
      status: "unverified-profile";
      profile: ZcashMeProfile;
      transport: PrivacyTransport;
      znsMatched: boolean;
    }
  | {
      status: "address-mismatch";
      profile: ZcashMeProfile;
      transport: PrivacyTransport;
      /** On-chain ZNS address (or the address resolved via ZNS). */
      znsAddress: string;
      /** Conflicting address listed on the Zcash.me directory profile. */
      profileAddress: string;
    }
  | {
      status: "not-found";
      transport: PrivacyTransport;
    }
  | {
      status: "mixnet-wait";
      transport: PrivacyTransport;
      detail?: string;
    }
  | {
      status: "error";
      transport: PrivacyTransport;
      reason: Exclude<ZcashMeLookupFailureReason, "not-found" | "mixnet-not-ready">;
      detail?: string;
    };

/** Slash handle syntax entered in recipient fields, e.g. `/alice` or `/yoshi_1`. */
const SLASH_HANDLE_RE = /^\/([a-z0-9][a-z0-9_-]{0,61})$/i;
/** At-handle syntax, e.g. `@alice`. */
const AT_HANDLE_RE = /^@([a-z0-9][a-z0-9_-]{0,61})$/i;
/** Bare Zcash.me username. */
const BARE_USERNAME_RE = /^[a-z0-9][a-z0-9_-]{0,61}$/i;
/** Text that begins like a Zcash address or payment URI — never a username. */
const ADDRESS_LIKE_RE = /^(u1|utest1|uregtest1|zs1|ztestsapling|zregtestsapling|t1|t3|tm|tex|zcash:)/i;
/** ASCII control characters (rejected in URLs). */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001F\u007F]/;
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_GLOBAL_RE = /[\u0000-\u001F\u007F]/g;
/** Safe raster image data URI (explicitly excludes SVG). */
const SAFE_AVATAR_DATA_URI_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_BIO_LENGTH = 500;

type ProfileCacheEntry = {
  result: ZcashMeLookupResult;
  expiresAt: number;
};

type AvatarCacheEntry = {
  dataUri: string | null;
  expiresAt: number;
};

const profileCache: Map<string, ProfileCacheEntry> = new Map();
const inflightLookups: Map<string, Promise<ZcashMeLookupResult>> = new Map();
const avatarCache: Map<string, AvatarCacheEntry> = new Map();
const inflightAvatars: Map<string, Promise<string | null>> = new Map();

/** True if `input` is a Zcash.me slash handle such as `/alice`. */
export function isSlashHandle(input: string): boolean {
  return SLASH_HANDLE_RE.test(input.trim());
}

/** Extracts the lowercased username from a slash handle (`/Alice` -> `alice`), or null. */
export function extractSlashHandle(input: string): string | null {
  const m = input.trim().match(SLASH_HANDLE_RE);
  return m ? m[1].toLowerCase() : null;
}

/**
 * Normalizes a ZNS alias (`alice.zcash`, `alice.zec`), slash handle (`/alice`),
 * `@alice`, or bare username (`alice`) into a canonical Zcash.me username.
 * Returns null for addresses, URIs, or invalid identifiers.
 */
export function extractZcashMeUsername(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || ADDRESS_LIKE_RE.test(trimmed)) return null;

  if (isZnsAlias(trimmed)) {
    return extractZnsName(trimmed);
  }
  const slash = extractSlashHandle(trimmed);
  if (slash) return slash;

  const atMatch = trimmed.match(AT_HANDLE_RE);
  if (atMatch) return atMatch[1].toLowerCase();

  if (BARE_USERNAME_RE.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return null;
}

/**
 * Defense-in-depth HTTPS URL check: requires `https:` scheme, non-empty host,
 * no embedded credentials, and no ASCII control characters.
 */
export function isSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHARS_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (!parsed.hostname) return false;
    if (parsed.username || parsed.password) return false;
    return true;
  } catch {
    return false;
  }
}

/** True only for raster image base64 `data:` URIs (PNG/JPEG/WebP/GIF — never SVG). */
export function isSafeAvatarDataUri(raw: unknown): raw is string {
  return typeof raw === "string" && SAFE_AVATAR_DATA_URI_RE.test(raw);
}

/** Strips unsafe / malformed links while normalizing platform and label text. */
export function sanitizeZcashMeLinks(links: unknown): ZcashMeLink[] {
  if (!Array.isArray(links)) return [];
  const out: ZcashMeLink[] = [];
  const seen = new Set<string>();
  for (const item of links) {
    if (!item || typeof item !== "object") continue;
    const rawUrl = (item as { url?: unknown }).url;
    if (!isSafeHttpsUrl(rawUrl)) continue;
    const url = rawUrl.trim();
    if (seen.has(url)) continue;
    seen.add(url);

    const rawPlatform = (item as { platform?: unknown }).platform;
    const rawLabel = (item as { label?: unknown }).label;
    const platform = typeof rawPlatform === "string" ? rawPlatform.replace(CONTROL_CHARS_GLOBAL_RE, "").trim().slice(0, 40) : "";
    let fallbackHost = "Link";
    try {
      fallbackHost = new URL(url).hostname.replace(/^www\./i, "");
    } catch {
      // already validated above
    }
    const label =
      typeof rawLabel === "string" && rawLabel.trim()
        ? rawLabel.replace(CONTROL_CHARS_GLOBAL_RE, "").trim().slice(0, 80)
        : platform || fallbackHost;
    out.push({ platform: platform || fallbackHost, label, url });
  }
  return out;
}

/** Builds a safe canonical Zcash.me profile URL for a validated username. */
export function zcashMeProfileUrl(username: string): string | null {
  const normalized = extractZcashMeUsername(username);
  if (!normalized) return null;
  const url = `https://zcash.me/${encodeURIComponent(normalized)}`;
  return isSafeHttpsUrl(url) ? url : null;
}

function normalizeTransport(raw: unknown): PrivacyTransport {
  return raw === "clearnet" ? "clearnet" : "nym";
}

function sanitizeProfile(raw: ZcashMeProfile, fallbackUsername: string): ZcashMeProfile {
  const cleanStr = (v: unknown, maxLen: number): string | null => {
    if (typeof v !== "string") return null;
    const s = v.replace(CONTROL_CHARS_GLOBAL_RE, " ").trim();
    return s ? s.slice(0, maxLen) : null;
  };
  const username = extractZcashMeUsername(typeof raw.username === "string" ? raw.username : "") ?? fallbackUsername;
  return {
    username,
    displayName: cleanStr(raw.displayName, 120),
    address: cleanStr(raw.address, 512),
    addressVerified: Boolean(raw.addressVerified),
    znsActive: Boolean(raw.znsActive),
    lastVerifiedAt: cleanStr(raw.lastVerifiedAt, 64),
    bio: cleanStr(raw.bio, MAX_BIO_LENGTH),
    location: cleanStr(raw.location, 120),
    profileImageUrl: isSafeHttpsUrl(raw.profileImageUrl) ? raw.profileImageUrl.trim() : null,
    links: sanitizeZcashMeLinks(raw.links),
  };
}

/**
 * Synchronous read of a non-expired cached lookup result (useful to avoid UI
 * flicker when opening SendConfirmModal right after ToAddrBox looked up a name).
 */
export function getCachedZcashMeLookup(identifier: string): ZcashMeLookupResult | null {
  const username = extractZcashMeUsername(identifier);
  if (!username) return null;
  const entry = profileCache.get(username);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    profileCache.delete(username);
    return null;
  }
  return entry.result;
}

/**
 * Look up a Zcash.me profile via Electron IPC (`zcashme:lookup`).
 * Accepts ZNS aliases (`alice.zcash`, `alice.zec`), slash handles (`/alice`),
 * `@alice`, or bare usernames (`alice`).
 */
export async function lookupZcashMeProfile(
  identifier: string,
  { fresh = false }: { fresh?: boolean } = {},
): Promise<ZcashMeLookupResult> {
  const username = extractZcashMeUsername(identifier);
  if (!username) {
    return { ok: false, reason: "invalid-username", transport: "nym" };
  }

  if (!fresh) {
    const cached = getCachedZcashMeLookup(username);
    if (cached) return cached;

    const existing = inflightLookups.get(username);
    if (existing) return existing;
  }

  const run = (async (): Promise<ZcashMeLookupResult> => {
    try {
      const raw: unknown = await ipcRenderer.invoke(
        "zcashme:lookup",
        username,
        fresh ? { fresh: true } : undefined,
      );

      if (!raw || typeof raw !== "object") {
        return { ok: false, reason: "not-found", transport: "nym" };
      }

      const record = raw as Record<string, unknown>;
      const transport = normalizeTransport(record.transport);

      if (record.ok === true && record.profile && typeof record.profile === "object") {
        const sanitized: ZcashMeLookupResult = {
          ok: true,
          profile: sanitizeProfile(record.profile as ZcashMeProfile, username),
          transport,
          cached: Boolean(record.cached),
          fetchedAt: typeof record.fetchedAt === "number" ? record.fetchedAt : Date.now(),
        };
        profileCache.set(username, { result: sanitized, expiresAt: Date.now() + CACHE_TTL_MS });
        return sanitized;
      }

      const reasonRaw = record.reason;
      const reason: ZcashMeLookupFailureReason =
        reasonRaw === "invalid-username" ||
        reasonRaw === "not-found" ||
        reasonRaw === "mixnet-not-ready" ||
        reasonRaw === "mixnet-error" ||
        reasonRaw === "network" ||
        reasonRaw === "parse-error"
          ? reasonRaw
          : "network";

      const failed: ZcashMeLookupResult = {
        ok: false,
        reason,
        transport,
        detail: typeof record.detail === "string" ? record.detail : undefined,
      };

      // Cache confirmed not-found responses, but never cache transient errors
      // (mixnet-not-ready, mixnet-error, network, parse-error) so retries work.
      if (reason === "not-found") {
        profileCache.set(username, { result: failed, expiresAt: Date.now() + CACHE_TTL_MS });
      }
      return failed;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      return { ok: false, reason: "network", transport: "nym", detail };
    } finally {
      inflightLookups.delete(username);
    }
  })();

  if (!fresh) {
    inflightLookups.set(username, run);
  }
  return run;
}

/**
 * Fetches an avatar image through the main-process CSP-safe proxy (`zcashme:avatar`).
 * Returns a validated raster `data:` URI or `null` (including fail-closed when Mixnet
 * Mode is active, so the UI renders a clean initials fallback with zero clearnet leak).
 */
export async function fetchZcashMeAvatar(profileImageUrl: string | null | undefined): Promise<string | null> {
  if (!isSafeHttpsUrl(profileImageUrl)) return null;
  const url = profileImageUrl.trim();

  const cached = avatarCache.get(url);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.dataUri;
  }

  const inflight = inflightAvatars.get(url);
  if (inflight) return inflight;

  const run = (async (): Promise<string | null> => {
    try {
      const raw: unknown = await ipcRenderer.invoke("zcashme:avatar", url);
      const dataUri = isSafeAvatarDataUri(raw) ? raw : null;
      // Only cache non-null avatars so turning mixnet off or retrying can load later.
      if (dataUri) {
        avatarCache.set(url, { dataUri, expiresAt: Date.now() + CACHE_TTL_MS });
      }
      return dataUri;
    } catch {
      return null;
    } finally {
      inflightAvatars.delete(url);
    }
  })();

  inflightAvatars.set(url, run);
  return run;
}

/**
 * Pure verification verdict comparing a Zcash.me profile lookup result against
 * an optional ZNS on-chain resolved address.
 *
 * Priority order:
 *   1. Non-ok lookup -> `not-found` | `mixnet-wait` | `error`
 *   2. Conflicting addresses (`znsAddress` and `profile.address` both present and unequal) -> `address-mismatch`
 *   3. `profile.addressVerified === true` with a non-empty address -> `verified-match`
 *   4. Otherwise -> `unverified-profile`
 */
export function evaluateRecipientVerification(
  lookup: ZcashMeLookupResult,
  znsAddress?: string | null,
): VerificationVerdict {
  if (!lookup.ok) {
    if (lookup.reason === "not-found") {
      return { status: "not-found", transport: lookup.transport };
    }
    if (lookup.reason === "mixnet-not-ready") {
      return { status: "mixnet-wait", transport: lookup.transport, detail: lookup.detail };
    }
    return {
      status: "error",
      transport: lookup.transport,
      reason: lookup.reason,
      detail: lookup.detail,
    };
  }

  const normZns = typeof znsAddress === "string" ? znsAddress.trim() : "";
  const normProfile = typeof lookup.profile.address === "string" ? lookup.profile.address.trim() : "";

  if (normZns && normProfile && normZns !== normProfile) {
    return {
      status: "address-mismatch",
      profile: lookup.profile,
      transport: lookup.transport,
      znsAddress: normZns,
      profileAddress: normProfile,
    };
  }

  const znsMatched = Boolean(normZns && normProfile && normZns === normProfile);

  if (lookup.profile.addressVerified && normProfile) {
    return {
      status: "verified-match",
      profile: lookup.profile,
      transport: lookup.transport,
      znsMatched,
    };
  }

  return {
    status: "unverified-profile",
    profile: lookup.profile,
    transport: lookup.transport,
    znsMatched,
  };
}

/** Test-only: clear all in-memory profile & avatar caches. */
export function _clearZcashMeCacheForTests(): void {
  profileCache.clear();
  inflightLookups.clear();
  avatarCache.clear();
  inflightAvatars.clear();
}