// Zcash Names Service (ZNS) — renderer-side reverse-lookup manager & React hook.
//
// Maps counterparty Unified Addresses from payment history back to ZNS names
// via the main-process "zns:reverse-lookup" / "zns:reverse-lookup-batch" IPC
// handlers. All network I/O stays in the main process (fail-closed over Nym
// Mixnet when Mixnet Mode is ON; clearnet only when Mixnet Mode is explicitly
// switched OFF).
//
// This module adds:
//   - per-(chain, address) TTL caching (including negative caching for empty results)
//   - per-address in-flight promise deduplication across concurrent callers
//   - chunked non-blocking batch resolution ordered newest-first
//   - transparent privacy transport tracking ("nym" | "clearnet" | "cache" | "mixnet-wait")

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ServerChainNameEnum } from "../components/appstate";
import { ipcRenderer } from "../electronBridge";
import type { ZnsTransport } from "./zns";

export type ZnsReverseEntry = {
  name: string;
  address: string;
  txid: string;
  height: number;
  lastAction: string;
  expiresAt: string;
};

export type ZnsReverseTransport = "nym" | "clearnet" | "cache" | "mixnet-wait";

export type ZnsReverseErrorReason =
  | "invalid-address"
  | "invalid-input"
  | "unsupported-chain"
  | "mixnet-not-ready"
  | "mixnet-error"
  | "network";

export type ZnsReverseSummary = {
  /** Primary formatted alias, e.g. "alice.zcash". */
  primary: string;
  /** All deduplicated formatted aliases pointing to this address. */
  all: string[];
  /** Number of additional aliases beyond `primary`. */
  extraCount: number;
};

export type ZnsReverseSingleResult =
  | {
      ok: true;
      address: string;
      names: ZnsReverseEntry[];
      total: number;
      transport: ZnsReverseTransport;
      originTransport?: ZnsTransport;
      cached: boolean;
      resolvedAt: number;
    }
  | {
      ok: false;
      reason: ZnsReverseErrorReason;
      transport?: ZnsReverseTransport;
      detail?: string;
    };

export type ZnsReverseBatchResult =
  | {
      ok: true;
      results: Record<string, ZnsReverseEntry[]>;
      errors?: Record<string, string>;
      transport: ZnsReverseTransport;
      originTransport?: ZnsTransport;
      cachedCount: number;
      fetchedCount: number;
      resolvedAt: number;
    }
  | {
      ok: false;
      reason: ZnsReverseErrorReason;
      transport?: ZnsReverseTransport;
      detail?: string;
    };

type IpcReverseSingleResponse =
  | {
      ok: true;
      address: string;
      names: ZnsReverseEntry[];
      total?: number;
      transport?: ZnsTransport;
      cached?: boolean;
      resolvedAt?: number;
    }
  | {
      ok: false;
      reason: ZnsReverseErrorReason;
      transport?: ZnsTransport;
      detail?: string;
    };

type IpcReverseBatchResponse =
  | {
      ok: true;
      results: Record<string, ZnsReverseEntry[]>;
      errors?: Record<string, string>;
      transport?: ZnsTransport;
      cachedCount?: number;
      fetchedCount?: number;
      resolvedAt?: number;
    }
  | {
      ok: false;
      reason: ZnsReverseErrorReason;
      transport?: ZnsTransport;
      detail?: string;
    };

type ReverseCacheEntry = {
  entries: ZnsReverseEntry[];
  originTransport?: ZnsTransport;
  resolvedAt: number;
  expiresAtMs: number;
};

type AddressOutcome =
  | {
      ok: true;
      entries: ZnsReverseEntry[];
      transport: ZnsReverseTransport;
      originTransport?: ZnsTransport;
      cached: boolean;
      resolvedAt: number;
    }
  | {
      ok: false;
      reason: ZnsReverseErrorReason;
      transport?: ZnsReverseTransport;
      detail?: string;
    };

const REVERSE_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_BATCH_SIZE = 25;
const MAINNET_UA_RE = /^u1[0-9a-z]{2,}$/i;
const TESTNET_UA_RE = /^utest1[0-9a-z]{2,}$/i;
const ZNS_SUFFIX_RE = /\.(?:zcash|zec)$/i;

const reverseCache: Map<string, ReverseCacheEntry> = new Map();
const inFlightByKey: Map<string, Promise<AddressOutcome>> = new Map();

function cacheKeyOf(chain: string, address: string): string {
  return `${chain}:${address}`;
}

function normalizeEntries(raw: unknown): ZnsReverseEntry[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: ZnsReverseEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const entry = item as Partial<ZnsReverseEntry>;
    if (typeof entry.name !== "string") continue;
    const cleanName = entry.name.trim().toLowerCase();
    if (!cleanName) continue;
    const bare = cleanName.replace(ZNS_SUFFIX_RE, "");
    if (!bare || seen.has(bare)) continue;
    seen.add(bare);
    out.push({
      name: cleanName,
      address: typeof entry.address === "string" ? entry.address : "",
      txid: typeof entry.txid === "string" ? entry.txid : "",
      height: typeof entry.height === "number" ? entry.height : 0,
      lastAction: typeof entry.lastAction === "string" ? entry.lastAction : "",
      expiresAt: typeof entry.expiresAt === "string" ? entry.expiresAt : "",
    });
  }
  return out;
}

/** True when `chain` has a live ZNS registry (mainnet or testnet). */
export function isZnsSupportedChain(
  chain: ServerChainNameEnum | "" | undefined | null,
): chain is ServerChainNameEnum.mainChainName | ServerChainNameEnum.testChainName {
  return chain === ServerChainNameEnum.mainChainName || chain === ServerChainNameEnum.testChainName;
}

/** True when `address` is a Unified Address matching `chain` (eligible for ZNS reverse lookup). */
export function isZnsEligibleAddress(
  address: string | undefined | null,
  chain: ServerChainNameEnum | "" | undefined | null,
): boolean {
  if (typeof address !== "string" || !isZnsSupportedChain(chain)) return false;
  const trimmed = address.trim();
  if (!trimmed) return false;
  return chain === ServerChainNameEnum.mainChainName
    ? MAINNET_UA_RE.test(trimmed)
    : TESTNET_UA_RE.test(trimmed);
}

/** Formats a bare ZNS name (or alias) as a user-facing alias, e.g. "alice" -> "alice.zcash". */
export function formatZnsDisplayName(name: string): string {
  const cleaned = name.trim().toLowerCase();
  if (!cleaned) return "";
  return ZNS_SUFFIX_RE.test(cleaned) ? cleaned : `${cleaned}.zcash`;
}

/** Summarizes resolved reverse-lookup entries for a single UA into primary + "+N" extras. */
export function getZnsReverseSummary(entries: readonly ZnsReverseEntry[] | undefined): ZnsReverseSummary | null {
  if (!entries || entries.length === 0) return null;
  const seen = new Set<string>();
  const all: string[] = [];
  for (const entry of entries) {
    const formatted = formatZnsDisplayName(entry.name);
    if (!formatted) continue;
    const bare = formatted.replace(ZNS_SUFFIX_RE, "");
    if (seen.has(bare)) continue;
    seen.add(bare);
    all.push(formatted);
  }
  if (all.length === 0) return null;
  return {
    primary: all[0],
    all,
    extraCount: all.length - 1,
  };
}

/** Returns deduplicated, trimmed, chain-eligible UAs in their original order. */
export function dedupeEligibleAddresses(
  addresses: readonly (string | undefined | null)[],
  chain: ServerChainNameEnum | "" | undefined | null,
): string[] {
  if (!isZnsSupportedChain(chain)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const addr of addresses) {
    if (typeof addr !== "string") continue;
    const trimmed = addr.trim();
    if (!trimmed || seen.has(trimmed) || !isZnsEligibleAddress(trimmed, chain)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/** Combines transport indicators conservatively: any clearnet taint overrides nym. */
function mergeOriginTransport(
  a: ZnsTransport | undefined,
  b: ZnsTransport | undefined,
): ZnsTransport | undefined {
  if (a === "clearnet" || b === "clearnet") return "clearnet";
  if (a === "nym" || b === "nym") return "nym";
  return undefined;
}

function errorTransportFor(reason: ZnsReverseErrorReason, transport?: ZnsTransport): ZnsReverseTransport | undefined {
  if (reason === "mixnet-not-ready") return "mixnet-wait";
  return transport;
}

/** Reverse-lookup a single Unified Address via `zns:reverse-lookup` with cache + in-flight dedup. */
export async function reverseLookupZnsAddress(
  address: string,
  chain: ServerChainNameEnum | "",
  opts: { fresh?: boolean; limit?: number; offset?: number } = {},
): Promise<ZnsReverseSingleResult> {
  if (!isZnsSupportedChain(chain)) {
    return { ok: false, reason: "unsupported-chain" };
  }
  const trimmed = typeof address === "string" ? address.trim() : "";
  if (!isZnsEligibleAddress(trimmed, chain)) {
    return { ok: false, reason: "invalid-address" };
  }

  const key = cacheKeyOf(chain, trimmed);
  const now = Date.now();
  const cached = reverseCache.get(key);
  if (!opts.fresh && cached && cached.expiresAtMs > now) {
    return {
      ok: true,
      address: trimmed,
      names: cached.entries,
      total: cached.entries.length,
      transport: "cache",
      originTransport: cached.originTransport,
      cached: true,
      resolvedAt: cached.resolvedAt,
    };
  }

  if (!opts.fresh) {
    const existing = inFlightByKey.get(key);
    if (existing) {
      const outcome = await existing;
      if (outcome.ok) {
        return {
          ok: true,
          address: trimmed,
          names: outcome.entries,
          total: outcome.entries.length,
          transport: outcome.transport,
          originTransport: outcome.originTransport,
          cached: outcome.cached,
          resolvedAt: outcome.resolvedAt,
        };
      }
      return {
        ok: false,
        reason: outcome.reason,
        transport: outcome.transport,
        detail: outcome.detail,
      };
    }
  }

  const promise: Promise<AddressOutcome> = (async () => {
    let raw: IpcReverseSingleResponse | undefined;
    try {
      const hasOpts = opts.fresh !== undefined || opts.limit !== undefined || opts.offset !== undefined;
      raw = hasOpts
        ? await ipcRenderer.invoke("zns:reverse-lookup", trimmed, chain, opts)
        : await ipcRenderer.invoke("zns:reverse-lookup", trimmed, chain);
    } catch {
      return { ok: false, reason: "network" };
    }

    if (!raw || typeof raw !== "object") {
      return { ok: false, reason: "network" };
    }

    if (!raw.ok) {
      return {
        ok: false,
        reason: raw.reason,
        transport: errorTransportFor(raw.reason, raw.transport),
        detail: raw.detail,
      };
    }

    const entries = normalizeEntries(raw.names);
    const resolvedAt = typeof raw.resolvedAt === "number" ? raw.resolvedAt : Date.now();
    const isMainCached = raw.cached === true;
    const originTransport = raw.transport;
    reverseCache.set(key, {
      entries,
      originTransport,
      resolvedAt,
      expiresAtMs: Date.now() + REVERSE_CACHE_TTL_MS,
    });
    return {
      ok: true,
      entries,
      transport: isMainCached ? "cache" : (originTransport ?? "cache"),
      originTransport,
      cached: isMainCached,
      resolvedAt,
    };
  })();

  if (!opts.fresh) {
    inFlightByKey.set(key, promise);
  }

  try {
    const outcome = await promise;
    if (outcome.ok) {
      return {
        ok: true,
        address: trimmed,
        names: outcome.entries,
        total: outcome.entries.length,
        transport: outcome.transport,
        originTransport: outcome.originTransport,
        cached: outcome.cached,
        resolvedAt: outcome.resolvedAt,
      };
    }
    return {
      ok: false,
      reason: outcome.reason,
      transport: outcome.transport,
      detail: outcome.detail,
    };
  } finally {
    if (inFlightByKey.get(key) === promise) {
      inFlightByKey.delete(key);
    }
  }
}

/**
 * Reverse-lookup a batch of Unified Addresses via `zns:reverse-lookup-batch`.
 * Deduplicates addresses, skips non-UAs, serves warm renderer cache hits without
 * IPC, and shares in-flight promises across overlapping callers.
 */
export async function reverseLookupZnsBatch(
  addresses: readonly (string | undefined | null)[],
  chain: ServerChainNameEnum | "",
  opts: { fresh?: boolean; concurrency?: number } = {},
): Promise<ZnsReverseBatchResult> {
  if (!isZnsSupportedChain(chain)) {
    return { ok: false, reason: "unsupported-chain" };
  }

  const unique = dedupeEligibleAddresses(addresses, chain);
  if (unique.length === 0) {
    return {
      ok: true,
      results: {},
      transport: "cache",
      cachedCount: 0,
      fetchedCount: 0,
      resolvedAt: Date.now(),
    };
  }

  const now = Date.now();
  const results: Record<string, ZnsReverseEntry[]> = {};
  const errors: Record<string, string> = {};
  const toAwait: Array<{ address: string; promise: Promise<AddressOutcome> }> = [];
  const toFetch: string[] = [];

  let cachedCount = 0;
  let fetchedCount = 0;
  let originTransport: ZnsTransport | undefined;
  let latestResolvedAt = 0;

  for (const address of unique) {
    const key = cacheKeyOf(chain, address);
    const cached = reverseCache.get(key);
    if (!opts.fresh && cached && cached.expiresAtMs > now) {
      results[address] = cached.entries;
      cachedCount += 1;
      originTransport = mergeOriginTransport(originTransport, cached.originTransport);
      latestResolvedAt = Math.max(latestResolvedAt, cached.resolvedAt);
      continue;
    }
    if (!opts.fresh) {
      const existing = inFlightByKey.get(key);
      if (existing) {
        toAwait.push({ address, promise: existing });
        continue;
      }
    }
    toFetch.push(address);
  }

  let batchFailure: { reason: ZnsReverseErrorReason; transport?: ZnsReverseTransport; detail?: string } | null = null;

  if (toFetch.length > 0) {
    const resolvers = new Map<string, (outcome: AddressOutcome) => void>();
    const registeredPromises = new Map<string, Promise<AddressOutcome>>();

    for (const address of toFetch) {
      const key = cacheKeyOf(chain, address);
      let resolveFn!: (outcome: AddressOutcome) => void;
      const deferred = new Promise<AddressOutcome>((resolve) => {
        resolveFn = resolve;
      });
      resolvers.set(address, resolveFn);
      if (!opts.fresh) {
        inFlightByKey.set(key, deferred);
        registeredPromises.set(key, deferred);
      }
    }

    try {
      let raw: IpcReverseBatchResponse | undefined;
      try {
        const hasOpts = opts.fresh !== undefined || opts.concurrency !== undefined;
        raw = hasOpts
          ? await ipcRenderer.invoke("zns:reverse-lookup-batch", toFetch, chain, opts)
          : await ipcRenderer.invoke("zns:reverse-lookup-batch", toFetch, chain);
      } catch {
        raw = undefined;
      }

      if (!raw || typeof raw !== "object") {
        batchFailure = { reason: "network" };
        const outcome: AddressOutcome = { ok: false, reason: "network" };
        for (const address of toFetch) resolvers.get(address)?.(outcome);
      } else if (!raw.ok) {
        const transport = errorTransportFor(raw.reason, raw.transport);
        batchFailure = { reason: raw.reason, transport, detail: raw.detail };
        const outcome: AddressOutcome = {
          ok: false,
          reason: raw.reason,
          transport,
          detail: raw.detail,
        };
        for (const address of toFetch) resolvers.get(address)?.(outcome);
      } else {
        const resolvedAt = typeof raw.resolvedAt === "number" ? raw.resolvedAt : Date.now();
        latestResolvedAt = Math.max(latestResolvedAt, resolvedAt);
        originTransport = mergeOriginTransport(originTransport, raw.transport);

        const mainFetched = typeof raw.fetchedCount === "number" ? raw.fetchedCount : toFetch.length;
        const mainCached = typeof raw.cachedCount === "number" ? raw.cachedCount : 0;
        const mainAllCached = mainFetched === 0 && mainCached > 0;

        fetchedCount += mainFetched;
        cachedCount += mainCached;

        for (const address of toFetch) {
          const perAddrError = raw.errors?.[address];
          if (perAddrError) {
            errors[address] = perAddrError;
            resolvers.get(address)?.({
              ok: false,
              reason: "network",
              transport: raw.transport,
              detail: perAddrError,
            });
            continue;
          }

          const entries = normalizeEntries(raw.results?.[address]);
          results[address] = entries;
          reverseCache.set(cacheKeyOf(chain, address), {
            entries,
            originTransport: raw.transport,
            resolvedAt,
            expiresAtMs: Date.now() + REVERSE_CACHE_TTL_MS,
          });
          resolvers.get(address)?.({
            ok: true,
            entries,
            transport: mainAllCached ? "cache" : (raw.transport ?? "cache"),
            originTransport: raw.transport,
            cached: mainAllCached,
            resolvedAt,
          });
        }
      }
    } finally {
      for (const [key, registered] of registeredPromises.entries()) {
        if (inFlightByKey.get(key) === registered) {
          inFlightByKey.delete(key);
        }
      }
    }
  }

  if (toAwait.length > 0) {
    const awaited = await Promise.all(
      toAwait.map(async ({ address, promise }) => ({ address, outcome: await promise })),
    );
    for (const { address, outcome } of awaited) {
      if (outcome.ok) {
        results[address] = outcome.entries;
        if (outcome.cached) {
          cachedCount += 1;
        } else {
          fetchedCount += 1;
        }
        originTransport = mergeOriginTransport(originTransport, outcome.originTransport);
        latestResolvedAt = Math.max(latestResolvedAt, outcome.resolvedAt);
      } else {
        errors[address] = outcome.detail ?? outcome.reason;
        if (!batchFailure) {
          batchFailure = { reason: outcome.reason, transport: outcome.transport, detail: outcome.detail };
        }
      }
    }
  }

  // If nothing succeeded and we had a batch failure (e.g. mixnet-not-ready),
  // surface the failure explicitly so the UI reflects the fail-closed state.
  if (batchFailure && Object.keys(results).length === 0) {
    return {
      ok: false,
      reason: batchFailure.reason,
      transport: batchFailure.transport,
      detail: batchFailure.detail,
    };
  }

  // If mixnet-not-ready interrupted uncached addresses while some were cached,
  // still report the waiting state so we never hide that Nym is bootstrapping.
  if (batchFailure?.reason === "mixnet-not-ready") {
    return {
      ok: true,
      results,
      errors: { ...errors, _batch: batchFailure.reason },
      transport: "mixnet-wait",
      originTransport,
      cachedCount,
      fetchedCount,
      resolvedAt: latestResolvedAt || Date.now(),
    };
  }

  const finalTransport: ZnsReverseTransport =
    fetchedCount > 0 ? (originTransport ?? "nym") : "cache";

  return {
    ok: true,
    results,
    ...(Object.keys(errors).length > 0 ? { errors } : {}),
    transport: finalTransport,
    originTransport,
    cachedCount,
    fetchedCount,
    resolvedAt: latestResolvedAt || Date.now(),
  };
}

export type UseZnsReverseLookupOptions = {
  /**
   * Optional reactive trigger (e.g. `mixnetView.statusKey`). When it changes
   * while the hook is waiting on Nym or recovered from an error, uncached
   * addresses are automatically retried.
   */
  refreshKey?: string;
  /** Disable lookups completely when false (defaults to true). */
  enabled?: boolean;
};

export type ZnsReverseLookupState = {
  /** Resolved ZNS entries by UA (only addresses with >= 1 ZNS name). */
  byAddress: ReadonlyMap<string, readonly ZnsReverseEntry[]>;
  /** Effective privacy transport of the lookups shown. */
  transport: ZnsReverseTransport | null;
  /** Underlying network transport when `transport === "cache"`. */
  originTransport: ZnsTransport | null;
  /** True while one or more reverse-lookup chunks are in flight. */
  loading: boolean;
  /** Error reason from the latest failed chunk, if any. */
  error: ZnsReverseErrorReason | null;
  /** Optional diagnostic detail from main. */
  detail?: string;
  /** Manually retry failed/waiting lookups (pass `true` to bypass caches). */
  refresh: (fresh?: boolean) => void;
};

function readWarmCache(
  addresses: readonly string[],
  chain: ServerChainNameEnum.mainChainName | ServerChainNameEnum.testChainName,
): {
  byAddress: Map<string, readonly ZnsReverseEntry[]>;
  uncached: string[];
  originTransport: ZnsTransport | undefined;
  cachedCount: number;
} {
  const now = Date.now();
  const byAddress = new Map<string, readonly ZnsReverseEntry[]>();
  const uncached: string[] = [];
  let originTransport: ZnsTransport | undefined;
  let cachedCount = 0;

  for (const addr of addresses) {
    const cached = reverseCache.get(cacheKeyOf(chain, addr));
    if (cached && cached.expiresAtMs > now) {
      cachedCount += 1;
      originTransport = mergeOriginTransport(originTransport, cached.originTransport);
      if (cached.entries.length > 0) {
        byAddress.set(addr, cached.entries);
      }
    } else {
      uncached.push(addr);
    }
  }

  return { byAddress, uncached, originTransport, cachedCount };
}

/**
 * React hook that batches and caches ZNS reverse lookups for counterparty
 * unified addresses without blocking rendering.
 */
export function useZnsReverseLookup(
  addresses: readonly (string | undefined | null)[],
  chain: ServerChainNameEnum | "",
  options: UseZnsReverseLookupOptions = {},
): ZnsReverseLookupState {
  const { refreshKey, enabled = true } = options;

  const eligible = useMemo(
    () => (enabled ? dedupeEligibleAddresses(addresses, chain) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, chain, addresses.join("\n")],
  );
  const eligibleKey = eligible.join("\n");

  const [reloadTick, setReloadTick] = useState(0);
  const forceFreshRef = useRef(false);
  const prevRefreshKeyRef = useRef<string | undefined>(refreshKey);

  const [state, setState] = useState<{
    byAddress: Map<string, readonly ZnsReverseEntry[]>;
    transport: ZnsReverseTransport | null;
    originTransport: ZnsTransport | null;
    loading: boolean;
    error: ZnsReverseErrorReason | null;
    detail?: string;
  }>(() => {
    if (!enabled || !isZnsSupportedChain(chain) || eligible.length === 0) {
      return {
        byAddress: new Map(),
        transport: null,
        originTransport: null,
        loading: false,
        error: null,
      };
    }
    const warm = readWarmCache(eligible, chain);
    return {
      byAddress: warm.byAddress,
      transport: warm.uncached.length === 0 && warm.cachedCount > 0 ? "cache" : null,
      originTransport: warm.originTransport ?? null,
      loading: warm.uncached.length > 0,
      error: null,
    };
  });

  const refresh = useCallback((fresh = false) => {
    forceFreshRef.current = fresh;
    setReloadTick((n) => n + 1);
  }, []);

  // Auto-retry when external transport status (e.g. mixnetView.statusKey)
  // transitions while lookups were paused waiting for Nym or previously errored.
  useEffect(() => {
    const prev = prevRefreshKeyRef.current;
    prevRefreshKeyRef.current = refreshKey;
    if (prev === refreshKey) return;
    if (
      state.transport === "mixnet-wait" ||
      state.error === "mixnet-not-ready" ||
      state.error === "mixnet-error"
    ) {
      if (refreshKey === "mixnet.status.ready" || refreshKey === "mixnet.status.off") {
        setReloadTick((n) => n + 1);
      }
    }
  }, [refreshKey, state.transport, state.error]);

  useEffect(() => {
    if (!enabled || !isZnsSupportedChain(chain) || eligible.length === 0) {
      setState((prev) =>
        prev.byAddress.size === 0 &&
        prev.transport === null &&
        prev.originTransport === null &&
        !prev.loading &&
        prev.error === null
          ? prev
          : {
              byAddress: new Map(),
              transport: null,
              originTransport: null,
              loading: false,
              error: null,
            },
      );
      return;
    }

    const fresh = forceFreshRef.current;
    forceFreshRef.current = false;

    const warm = fresh
      ? {
          byAddress: new Map<string, readonly ZnsReverseEntry[]>(),
          uncached: [...eligible],
          originTransport: undefined as ZnsTransport | undefined,
          cachedCount: 0,
        }
      : readWarmCache(eligible, chain);

    if (warm.uncached.length === 0) {
      setState({
        byAddress: warm.byAddress,
        transport: warm.cachedCount > 0 ? "cache" : null,
        originTransport: warm.originTransport ?? null,
        loading: false,
        error: null,
      });
      return;
    }

    let cancelled = false;

    setState({
      byAddress: warm.byAddress,
      transport: warm.cachedCount > 0 ? "cache" : null,
      originTransport: warm.originTransport ?? null,
      loading: true,
      error: null,
    });

    (async () => {
      const merged = new Map<string, readonly ZnsReverseEntry[]>(warm.byAddress);
      let aggregateOrigin: ZnsTransport | undefined = warm.originTransport;
      let anyFetched = false;
      let anyCached = warm.cachedCount > 0;
      let finalError: ZnsReverseErrorReason | null = null;
      let finalDetail: string | undefined;
      let mixnetWait = false;

      for (let i = 0; i < warm.uncached.length; i += MAX_BATCH_SIZE) {
        if (cancelled) return;
        const chunk = warm.uncached.slice(i, i + MAX_BATCH_SIZE);
        const res = await reverseLookupZnsBatch(chunk, chain, fresh ? { fresh: true } : {});
        if (cancelled) return;

        if (!res.ok) {
          finalError = res.reason;
          finalDetail = res.detail;
          if (res.reason === "mixnet-not-ready") {
            mixnetWait = true;
            break;
          }
          // Stop further chunks on hard transport failure to avoid hammering.
          if (res.reason === "mixnet-error" || res.reason === "unsupported-chain") {
            break;
          }
          continue;
        }

        if (res.fetchedCount > 0) anyFetched = true;
        if (res.cachedCount > 0) anyCached = true;
        aggregateOrigin = mergeOriginTransport(aggregateOrigin, res.originTransport);

        for (const [addr, entries] of Object.entries(res.results)) {
          if (entries.length > 0) {
            merged.set(addr, entries);
          } else {
            merged.delete(addr);
          }
        }

        if (res.transport === "mixnet-wait") {
          mixnetWait = true;
          finalError = "mixnet-not-ready";
          break;
        }

        // Progressive update after each chunk so newest visible rows populate immediately.
        const hasMore = i + MAX_BATCH_SIZE < warm.uncached.length;
        setState({
          byAddress: new Map(merged),
          transport: anyFetched ? (aggregateOrigin ?? "nym") : anyCached ? "cache" : null,
          originTransport: aggregateOrigin ?? null,
          loading: hasMore,
          error: null,
        });
      }

      if (cancelled) return;

      const resolvedTransport: ZnsReverseTransport | null = mixnetWait
        ? "mixnet-wait"
        : anyFetched
          ? (aggregateOrigin ?? "nym")
          : anyCached
            ? "cache"
            : null;

      setState({
        byAddress: new Map(merged),
        transport: resolvedTransport,
        originTransport: aggregateOrigin ?? null,
        loading: false,
        error: finalError,
        detail: finalDetail,
      });
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, chain, eligibleKey, reloadTick]);

  return {
    byAddress: state.byAddress,
    transport: state.transport,
    originTransport: state.originTransport,
    loading: state.loading,
    error: state.error,
    detail: state.detail,
    refresh,
  };
}

/** Test-only: drop all cached reverse-lookup entries and in-flight promises. */
export function _clearZnsReverseCacheForTests(): void {
  reverseCache.clear();
  inFlightByKey.clear();
}
