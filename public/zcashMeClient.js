// Zcash.me Wallet API client (main process).
//
// Fetches recipient verification profiles from `https://zcash.me/api/lookup/{username}`:
//   - When Mixnet Mode is ON (default): routes GET requests through zingolib's
//     in-process Nym client (`native.mixnet_http_get`) and fails closed
//     (`mixnet-not-ready` / `mixnet-error`) if Nym is unavailable. Clearnet
//     `fetch` is NEVER invoked while Mixnet Mode is ON.
//   - When Mixnet Mode is explicitly OFF: uses clearnet HTTPS GET and tags
//     every response `transport: "clearnet"`.
//   - Strictly validates every external URL (`https://` only, no credentials,
//     no control characters) so untrusted profile links cannot inject unsafe
//     schemes into the renderer.
//   - Provides a CSP-safe `fetchAvatar(url)` helper returning a base64 `data:`
//     URI (PNG/JPEG/WebP/GIF only, <= 256 KiB, never SVG) ONLY for URLs
//     observed in lookup responses AND ONLY when Mixnet Mode is OFF (returns
//     `null` fail-closed when Mixnet Mode is ON so binary image downloads
//     never leak the user's IP over clearnet).

const ZCASHME_API_BASE = "https://zcash.me/api/lookup/";
const CACHE_TTL_MS = 5 * 60 * 1000;
const NYM_TIMEOUT_MS = 30 * 1000;
const CLEARNET_TIMEOUT_MS = 8 * 1000;
const AVATAR_TIMEOUT_MS = 8 * 1000;
const AVATAR_MAX_BYTES = 256 * 1024;
const MAX_CACHE_ENTRIES = 500;
const MAX_AVATAR_CACHE = 64;
const MAX_ALLOWED_AVATARS = 256;
const MAX_LINKS = 20;

const USERNAME_RE = /^[a-z0-9._-]{1,64}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const CONTROL_CHAR_GLOBAL_RE = /[\u0000-\u001f\u007f]+/g;
const IPV4_LITERAL_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const NUMERIC_HOST_RE = /^(?:0x[0-9a-f]+|\d+)$/i;
const ALLOWED_AVATAR_MIME = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

function isMixnetNotReadyError(err) {
  const msg = err && err.message ? err.message : String(err || "");
  return /not initialized|sender\s*exposed|mixnet\s*(is\s*)?off|wallet\s*(is\s*)?offline|not\s*ready|starting|bootstrapping|reconnecting|unattached/i.test(
    msg,
  );
}

function errorMessage(err) {
  return err && typeof err.message === "string" ? err.message : String(err || "unknown error");
}

/**
 * Normalizes a Zcash.me handle, slash handle (`/alice`), `@alice`, or ZNS
 * alias (`alice.zcash` / `alice.zec`) to a canonical URL-safe username.
 */
function normalizeUsername(raw) {
  if (typeof raw !== "string") return null;
  let cleaned = raw.trim().replace(/[A-Z]/g, (c) => c.toLowerCase());
  if (cleaned.startsWith("/") || cleaned.startsWith("@")) {
    cleaned = cleaned.slice(1);
  }
  cleaned = cleaned.replace(/\.(?:zcash|zec)$/, "");
  if (!cleaned || cleaned.includes("..") || cleaned.startsWith(".") || cleaned.endsWith(".")) {
    return null;
  }
  return USERNAME_RE.test(cleaned) ? cleaned : null;
}

/**
 * Strictly validates an untrusted external URL:
 *   - Must be `https:`
 *   - No embedded username/password credentials
 *   - No ASCII control characters
 */
function sanitizeHttpsUrl(raw) {
  if (typeof raw !== "string") return null;
  if (CONTROL_CHAR_RE.test(raw)) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:") return null;
  if (parsed.username || parsed.password) return null;
  if (!parsed.hostname) return null;
  return parsed.toString();
}

function isPublicHostname(hostname) {
  if (typeof hostname !== "string") return false;
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (!host) return false;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return false;
  }
  // Reject IPv6 literals ([::1], ::1) and IPv4 / numeric IP literals (127.0.0.1, 169.254.169.254, 2130706433).
  if (host.includes(":") || host.startsWith("[") || host.endsWith("]")) return false;
  if (IPV4_LITERAL_RE.test(host) || NUMERIC_HOST_RE.test(host)) return false;
  return true;
}

/**
 * Strictly validates an avatar URL: safe HTTPS URL on a public DNS hostname
 * (rejecting localhost, `.local`/`.internal`, and IP literals to block SSRF).
 */
function sanitizeAvatarUrl(raw) {
  const safe = sanitizeHttpsUrl(raw);
  if (!safe) return null;
  try {
    const parsed = new URL(safe);
    return isPublicHostname(parsed.hostname) ? safe : null;
  } catch {
    return null;
  }
}

function cleanText(val, maxLen) {
  if (typeof val !== "string") return null;
  const trimmed = val.replace(CONTROL_CHAR_GLOBAL_RE, "").trim();
  if (!trimmed) return null;
  return trimmed.length > maxLen ? trimmed.slice(0, maxLen) : trimmed;
}

function parseLinks(rawLinks) {
  if (!Array.isArray(rawLinks)) return [];
  const links = [];
  for (const item of rawLinks) {
    if (!item || typeof item !== "object") continue;
    const url = sanitizeHttpsUrl(item.url);
    if (!url) continue;
    const platform = cleanText(item.platform, 64) || "Link";
    const label = cleanText(item.label, 128) || platform;
    links.push({ platform, label, url });
    if (links.length >= MAX_LINKS) break;
  }
  return links;
}

function parseProfile(raw, fallbackUsername) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const username = cleanText(raw.username, 64) || fallbackUsername;
  if (!username) return null;

  const displayName = cleanText(raw.display_name !== undefined ? raw.display_name : raw.displayName, 128);
  const address = cleanText(raw.address, 300);
  const addressVerified = raw.address_verified === true || raw.addressVerified === true;
  const znsActive = raw.zns_active === true || raw.znsActive === true;
  const lastVerifiedAt = cleanText(raw.last_verified_at !== undefined ? raw.last_verified_at : raw.lastVerifiedAt, 64);
  const bio = cleanText(raw.bio, 500);
  const location = cleanText(raw.location, 128);
  const profileImageUrl = sanitizeAvatarUrl(
    raw.profile_image_url !== undefined ? raw.profile_image_url : raw.profileImageUrl,
  );
  const links = parseLinks(raw.links);

  return {
    username,
    displayName,
    address,
    addressVerified,
    znsActive,
    lastVerifiedAt,
    bio,
    location,
    profileImageUrl,
    links,
  };
}

function cloneProfile(profile) {
  return {
    ...profile,
    links: profile.links.map((l) => ({ ...l })),
  };
}

function createZcashMeClient({
  getMixnetIntent,
  getMixnetStatus,
  mixnetHttpGet,
  fetchImpl = fetch,
  now = Date.now,
  cacheTtlMs = CACHE_TTL_MS,
  nymTimeoutMs = NYM_TIMEOUT_MS,
  clearnetTimeoutMs = CLEARNET_TIMEOUT_MS,
  avatarTimeoutMs = AVATAR_TIMEOUT_MS,
  maxCacheEntries = MAX_CACHE_ENTRIES,
  apiBase = ZCASHME_API_BASE,
  onTransportEvent = null,
}) {
  const cache = new Map();
  const inFlight = new Map();
  const allowedAvatarUrls = new Set();
  const avatarCache = new Map();

  function activeTransport() {
    return typeof getMixnetIntent === "function" && getMixnetIntent() === "off" ? "clearnet" : "nym";
  }

  function readCache(key) {
    const entry = cache.get(key);
    if (!entry) return null;
    if (entry.expiresAtMs <= now()) {
      cache.delete(key);
      return null;
    }
    return entry.value;
  }

  function writeCache(key, value) {
    if (cache.size >= maxCacheEntries && !cache.has(key)) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(key, { value, expiresAtMs: now() + cacheTtlMs });
  }

  function rememberAvatarUrl(url) {
    if (!url) return;
    if (allowedAvatarUrls.size >= MAX_ALLOWED_AVATARS && !allowedAvatarUrls.has(url)) {
      const oldest = allowedAvatarUrls.values().next().value;
      if (oldest !== undefined) allowedAvatarUrls.delete(oldest);
    }
    allowedAvatarUrls.add(url);
  }

  function writeAvatarCache(url, dataUri) {
    if (avatarCache.size >= MAX_AVATAR_CACHE && !avatarCache.has(url)) {
      const oldest = avatarCache.keys().next().value;
      if (oldest !== undefined) avatarCache.delete(oldest);
    }
    avatarCache.set(url, dataUri);
  }

  function notify(level, text) {
    if (typeof onTransportEvent === "function") {
      try {
        onTransportEvent(level, text);
      } catch {
        // Never disrupt profile lookups on journaling failure.
      }
    }
  }

  async function getOverNym(url) {
    if (typeof getMixnetStatus === "function") {
      const status = await getMixnetStatus();
      if (!status || !status.ready) {
        const stateLabel = status && status.state ? status.state : "not ready";
        return { ok: false, reason: "mixnet-not-ready", detail: `Nym mixnet is ${stateLabel}` };
      }
    }
    if (typeof mixnetHttpGet !== "function") {
      return { ok: false, reason: "mixnet-not-ready", detail: "Native mixnet GET bridge is unavailable" };
    }
    try {
      const rawJson = await mixnetHttpGet(url, nymTimeoutMs);
      let envelope;
      try {
        envelope = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
      } catch (e) {
        return { ok: false, reason: "parse-error", detail: `invalid native JSON envelope: ${errorMessage(e)}` };
      }
      const status = envelope && typeof envelope.status === "number" ? envelope.status : 0;
      const body = envelope && typeof envelope.body === "string" ? envelope.body : "";
      if (status === 404) return { ok: false, reason: "not-found" };
      if (status < 200 || status >= 300) {
        return { ok: false, reason: "mixnet-error", detail: `Zcash.me HTTP ${status}` };
      }
      notify("info", "Zcash.me profile lookup answered over the mixnet");
      return { ok: true, body };
    } catch (err) {
      if (isMixnetNotReadyError(err)) {
        return { ok: false, reason: "mixnet-not-ready", detail: errorMessage(err) };
      }
      notify("warn", `Zcash.me lookup failed over mixnet: ${errorMessage(err)}`);
      return { ok: false, reason: "mixnet-error", detail: errorMessage(err) };
    }
  }

  async function getOverClearnet(url) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), clearnetTimeoutMs) : null;
    try {
      const res = await fetchImpl(url, {
        method: "GET",
        headers: { Accept: "application/json" },
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (res.status === 404) return { ok: false, reason: "not-found" };
      if (!res.ok) return { ok: false, reason: "network", detail: `Zcash.me HTTP ${res.status}` };
      const body = await res.text();
      return { ok: true, body };
    } catch (err) {
      return { ok: false, reason: "network", detail: errorMessage(err) };
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  async function lookup(rawUsername, opts = {}) {
    const transport = activeTransport();
    const normalized = normalizeUsername(rawUsername);
    if (!normalized) {
      return { ok: false, reason: "invalid-username", transport };
    }

    const fresh = Boolean(opts && opts.fresh);
    const cacheKey = `${transport}:${normalized}`;
    if (!fresh) {
      const cached = readCache(cacheKey);
      if (cached) {
        return cached.ok
          ? { ...cached, profile: cloneProfile(cached.profile), cached: true }
          : { ...cached, cached: true };
      }
      if (inFlight.has(cacheKey)) {
        const res = await inFlight.get(cacheKey);
        return res.ok ? { ...res, profile: cloneProfile(res.profile) } : { ...res };
      }
    }

    const url = `${apiBase}${encodeURIComponent(normalized)}`;
    const run = async () => {
      const response = transport === "nym" ? await getOverNym(url) : await getOverClearnet(url);
      if (!response.ok) {
        if (response.reason === "not-found") {
          const notFound = { ok: false, reason: "not-found", transport };
          writeCache(cacheKey, notFound);
          return { ...notFound, cached: false };
        }
        return { ok: false, reason: response.reason, transport, detail: response.detail };
      }

      let parsedJson;
      try {
        parsedJson = JSON.parse(response.body);
      } catch (err) {
        return { ok: false, reason: "parse-error", transport, detail: errorMessage(err) };
      }

      const profile = parseProfile(parsedJson, normalized);
      if (!profile) {
        return { ok: false, reason: "parse-error", transport, detail: "Malformed Zcash.me profile payload" };
      }

      if (profile.profileImageUrl) {
        rememberAvatarUrl(profile.profileImageUrl);
      }

      const entry = {
        ok: true,
        profile,
        transport,
        fetchedAt: now(),
      };
      writeCache(cacheKey, entry);
      return { ...entry, profile: cloneProfile(profile), cached: false };
    };

    const promise = run().finally(() => {
      if (inFlight.get(cacheKey) === promise) inFlight.delete(cacheKey);
    });
    if (!fresh) inFlight.set(cacheKey, promise);
    return promise;
  }

  async function readBoundedBody(res, maxBytes) {
    if (res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      const chunks = [];
      let total = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          const buf = Buffer.isBuffer(value) ? value : Buffer.from(value);
          total += buf.byteLength;
          if (total > maxBytes) {
            await reader.cancel().catch(() => {});
            return null;
          }
          chunks.push(buf);
        }
      } finally {
        if (typeof reader.releaseLock === "function") {
          try {
            reader.releaseLock();
          } catch {
            // Reader already closed/cancelled.
          }
        }
      }
      return Buffer.concat(chunks, total);
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    return bytes.byteLength > maxBytes ? null : bytes;
  }

  /**
   * CSP-safe avatar proxy returning a base64 `data:` URI for allowlisted
   * profile image URLs. Fails closed (`null`) whenever Mixnet Mode is ON so
   * binary avatar downloads never leak the user's IP over clearnet.
   */
  async function fetchAvatar(rawUrl) {
    if (activeTransport() !== "clearnet") return null;
    const sanitized = sanitizeAvatarUrl(rawUrl);
    if (!sanitized || !allowedAvatarUrls.has(sanitized)) return null;
    if (avatarCache.has(sanitized)) return avatarCache.get(sanitized);

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), avatarTimeoutMs) : null;
    try {
      const res = await fetchImpl(sanitized, {
        method: "GET",
        redirect: "error",
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (res.url && !sanitizeAvatarUrl(res.url)) {
        writeAvatarCache(sanitized, null);
        return null;
      }
      const headers = res.headers && typeof res.headers.get === "function" ? res.headers : null;
      const contentTypeHeader = headers ? headers.get("content-type") : "";
      const mime = String(contentTypeHeader || "")
        .split(";")[0]
        .trim()
        .toLowerCase();
      if (!res.ok || !ALLOWED_AVATAR_MIME.has(mime)) {
        writeAvatarCache(sanitized, null);
        return null;
      }
      const contentLengthHeader = headers ? headers.get("content-length") : null;
      if (contentLengthHeader !== null && contentLengthHeader !== "") {
        const declaredBytes = Number(contentLengthHeader);
        if (Number.isFinite(declaredBytes) && declaredBytes > AVATAR_MAX_BYTES) {
          writeAvatarCache(sanitized, null);
          return null;
        }
      }
      const bytes = await readBoundedBody(res, AVATAR_MAX_BYTES);
      if (!bytes || bytes.byteLength === 0 || bytes.byteLength > AVATAR_MAX_BYTES) {
        writeAvatarCache(sanitized, null);
        return null;
      }
      const dataUri = `data:${mime};base64,${bytes.toString("base64")}`;
      writeAvatarCache(sanitized, dataUri);
      return dataUri;
    } catch {
      return null;
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  function clearCache() {
    cache.clear();
    avatarCache.clear();
    allowedAvatarUrls.clear();
  }

  return {
    lookup,
    fetchAvatar,
    clearCache,
  };
}

module.exports = {
  ZCASHME_API_BASE,
  CACHE_TTL_MS,
  NYM_TIMEOUT_MS,
  CLEARNET_TIMEOUT_MS,
  AVATAR_MAX_BYTES,
  MAX_ALLOWED_AVATARS,
  ALLOWED_AVATAR_MIME,
  normalizeUsername,
  sanitizeHttpsUrl,
  sanitizeAvatarUrl,
  isPublicHostname,
  parseProfile,
  createZcashMeClient,
};
