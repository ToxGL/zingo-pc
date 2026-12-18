// Zcash Name System (ZNS) main-process transport & protocol helpers.
//
// Implements the zns-resolver v0.19 JSON-RPC 2.0 protocol, pricing law, and
// mint claim memo builder with privacy-first routing:
//   - When Mixnet Mode is ON (default): ALL ZNS JSON-RPC POST requests route
//     through zingolib's in-process Nym client (`native.mixnet_http_post`) and
//     fail closed (`mixnet-not-ready` / `mixnet-error`) if Nym is unavailable.
//     Clearnet `fetch` is NEVER called while Mixnet Mode is ON.
//   - When Mixnet Mode is explicitly OFF: clearnet HTTPS POST is used and every
//     response is transparently tagged `transport: "clearnet"`.
//
// Everything external arrives by injection so unit tests can drive every branch
// deterministically without Electron or a live network.

const { bech32m } = require("bech32");

const CACHE_TTL_MS = 5 * 60 * 1000;
const NYM_TIMEOUT_MS = 30 * 1000;
const CLEARNET_TIMEOUT_MS = 8 * 1000;
const MAX_CACHE_ENTRIES = 1000;
const MAX_BATCH_ADDRESSES = 100;
const DEFAULT_BATCH_CONCURRENCY = 4;
const MAX_BATCH_CONCURRENCY = 6;
const MAX_TERM_YEARS = 99;
const MAX_MONEY = 21_000_000;
const ZATS_PER_ZEC = 100_000_000;
const MAX_ZATS = MAX_MONEY * ZATS_PER_ZEC;
const MAX_MEMO_BYTES = 512;

const NAME_RE = /^[a-z0-9]{1,63}$/;
const SIX_DIGITS_RE = /^\d{6}$/;
const MAINNET_UA_LENGTHS = Object.freeze([106, 141, 178, 213]);
const TESTNET_UA_LENGTHS = Object.freeze(MAINNET_UA_LENGTHS.map((n) => n + 4));

const ZNS_ACTIONS = Object.freeze(["claim", "update", "release", "sale", "list", "auction", "delist"]);
const ZNS_ACTION_SET = new Set(ZNS_ACTIONS);

/**
 * Registry viewing keys, treasury payment addresses, and JSON-RPC endpoints
 * matching zns-resolver/sdk/typescript/src/zns.ts (v0.19.0).
 * `urls` are tried in order on transport / 5xx failure (failover stays within
 * the active transport — Nym failover never drops to clearnet).
 */
const ZNS_NETWORKS = Object.freeze({
  mainnet: Object.freeze({
    urls: Object.freeze(["https://main.zcashnames.com", "https://light.zcash.me/zns-mainnet"]),
    viewingKey:
      "uview1209ld9y4fr2sel9q87kfjg7xm2sy53e3qf7dvcw3w8jwhhjpldl8z0vk0a6hveg4jk7xcn0rc9mr8yg77djfpc0uxrm5pqzt8q7ul4w0nvs3x5q9vmk9nm2crywtqaealek4mp47ur7ywu7g4g4xcdlwv6gnqzvu5panv5je2ps6rxmx4856unlt5wde8fpz8uhrqchmwhn2j252h3cyx5phad877xezerm6ex8l5kcfjw02ll7m0nspfufamh3ae9ea48395elptspnv6vvc70j2gcjrdze9syt8kpr2kc67flvg8687thdkpha7lpt9r4p9wjty90q2v2yjanqsr2zrecrqs7lfx9cpkmshf7jyh2vvwfqnyzwtpuy7p72hm2mjhperdafvm9u5rwa6s6urcy0uw30f687e3jnmas45qfqtwyz39kf6kxklfrdn7t4hkz56jegmlr8s8hwmt9wa8vz8zlmm76lrmzyj82nzpeqfu572njq",
    treasuryAddress:
      "u1f68wxdxsrswjl04kcc397a9ljedg88rl8dgazrk8l9v8jx6t3gqsktvqyvmc3ypgf4pum03q4ftvy5s0fe803nrxm8kw6dgzlvnv83nv",
  }),
  testnet: Object.freeze({
    urls: Object.freeze(["https://light.zcash.me/zns-testnet"]),
    viewingKey:
      "uviewtest1gkq78nsemsvs4qekadrv6qlqdmvcv2cct8k3c8cwycedpk90p8rtkx24qe8q73gg2ark8crqmmaavrerf7cxu0sp50an54crmeaalfxl72aetxnr89ksad4lvxzmnkyejhhwn65euzamt9wsukgfemeayhcesreasarmq600lfeju3qenh05e5e5cz6nhhsw3cfdcd3d08d0nxswxmkkxl2fq0hzv6t5dm3ftnz4y76236a49v3us4uq2tlsewf86tjtfwm6kue348me04rm7dw6uawv8myw7t5tyx2t453clhjz5f55lvh7hnvr8g8zt8lf4sy5rzq23ntp7g5ly6kyz2nkwfek06llhjtuz2fft9rg6cuuwg4n7299vajnmq6swg3sf563r0jjzuwuvfpjhmfmydar9dcu3fkuawt6u8qu08vhg5mthrcggrjuhht6f0perh0tqmdfrtgzvhjymay7h9ymvfxgd4r56uz6zrsf5gnvw5jy",
    treasuryAddress:
      "utest1tquw9k9qlsphhf30tau2qh758vfvf7xkvjea3rlc5mj4cjscgzfzgjeafjnl7r8tvv0akq3v2ze5q0azf4lnd4vf7kusrfensdsrr7tsgruvuqk0dv0hepnrk0pzgz3fj0mxc0lr29yf65nkwvw74gzep4792rkqa769lxl0sua09s0r",
  }),
});

/**
 * ZNS pricing law matching zns-mint/mint/src/mint/pricing.rs and
 * zns-resolver/sdk/typescript/src/pricing.ts (display-only; the mint computes
 * the authoritative ZEC charge on-chain at payment time).
 */
const ZNS_PRICING = Object.freeze({
  annualUsd: Object.freeze({
    1: 12480,
    2: 2720,
    3: 920,
    4: 472,
    5: 188,
    6: 112,
    7: 48,
    8: 32,
    9: 24,
    minimum: 18,
  }),
  foreverMultiple: 4,
});

function chainToNetwork(chain) {
  if (chain === "main" || chain === "mainnet") return "mainnet";
  if (chain === "test" || chain === "testnet") return "testnet";
  return null;
}

/**
 * Normalizes a ZNS name or `.zcash`/`.zec` alias to a canonical bare name
 * (`[a-z0-9]{1,63}`), or returns null if invalid.
 */
function normalizeZnsName(raw) {
  if (typeof raw !== "string") return null;
  const lowered = raw.trim().replace(/[A-Z]/g, (c) => c.toLowerCase());
  const bare = lowered.replace(/\.(?:zcash|zec)$/, "");
  return NAME_RE.test(bare) ? bare : null;
}

/**
 * Validates a Zcash Unified Address for mint acceptance (length + bech32m
 * checksum + `u`/`utest` prefix), matching zns-resolver v0.19.
 */
function isValidUnifiedAddress(address) {
  if (typeof address !== "string") return false;
  const lengths = address.startsWith("utest1") ? TESTNET_UA_LENGTHS : MAINNET_UA_LENGTHS;
  if (!lengths.includes(address.length) || address !== address.toLowerCase()) return false;
  try {
    const { prefix } = bech32m.decode(address, 1000);
    return prefix === "u" || prefix === "utest";
  } catch {
    return false;
  }
}

/**
 * Validates that an address is a syntactically valid bech32m Unified Address
 * matching the target chain (`u` for mainnet, `utest` for testnet).
 */
function isPlausibleUnifiedAddressForChain(address, chain) {
  if (typeof address !== "string") return false;
  const network = chainToNetwork(chain);
  if (!network) return false;
  const trimmed = address.trim();
  if (trimmed.length < 60 || trimmed !== trimmed.toLowerCase()) return false;
  const expectedPrefix = network === "testnet" ? "utest" : "u";
  if (!trimmed.startsWith(`${expectedPrefix}1`)) return false;
  try {
    const { prefix } = bech32m.decode(trimmed, 1000);
    return prefix === expectedPrefix;
  } catch {
    return false;
  }
}

function annualUsd(name) {
  const len = Math.max(1, typeof name === "string" ? name.length : 1);
  return len <= 9 ? ZNS_PRICING.annualUsd[len] : ZNS_PRICING.annualUsd.minimum;
}

function foreverUsd(name) {
  return annualUsd(name) * ZNS_PRICING.foreverMultiple;
}

function quoteZats(usd, zatsPerUsd) {
  return Math.ceil(usd * zatsPerUsd);
}

function isZats(zats) {
  return Number.isSafeInteger(zats) && zats >= 0 && zats <= MAX_ZATS;
}

function encodeZec(zats) {
  if (!isZats(zats)) {
    throw new Error("ZNS: an amount is whole zatoshis within the money supply.");
  }
  const whole = Math.floor(zats / ZATS_PER_ZEC);
  const frac = zats % ZATS_PER_ZEC;
  if (frac === 0) return String(whole);
  return `${whole}.${String(frac).padStart(8, "0").replace(/0+$/, "")}`;
}

function toBase64Url(text) {
  return Buffer.from(text, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function buildZip321Uri({ address, amount, memo }) {
  if (typeof address !== "string" || !/^[A-Za-z0-9]+$/.test(address)) {
    throw new Error("ZNS: a payment URI needs an address of ASCII letters and digits.");
  }
  const params = [];
  if (amount !== undefined && amount !== "") {
    if (typeof amount !== "string" || !/^\d+(\.\d{1,8})?$/.test(amount)) {
      throw new Error("ZNS: the amount is a decimal ZEC value with at most 8 decimal places.");
    }
    const [whole, fraction = ""] = amount.split(".");
    if (Number(whole) > MAX_MONEY || (Number(whole) === MAX_MONEY && /[1-9]/.test(fraction))) {
      throw new Error(`ZNS: the amount is more than ${MAX_MONEY} ZEC.`);
    }
    params.push(`amount=${amount}`);
  }
  if (memo) {
    if (address.startsWith("t")) {
      throw new Error("ZNS: a transparent address cannot receive a memo.");
    }
    if (Buffer.byteLength(memo, "utf8") > MAX_MEMO_BYTES) {
      throw new Error(`ZNS: the memo is more than ${MAX_MEMO_BYTES} bytes.`);
    }
    params.push(`memo=${toBase64Url(memo)}`);
  }
  return params.length ? `zcash:${address}?${params.join("&")}` : `zcash:${address}`;
}

function parseTerm(term) {
  if (term === "forever") return { field: "forever", years: null };
  if (term && typeof term === "object" && Number.isInteger(term.years)) {
    if (term.years >= 1 && term.years <= MAX_TERM_YEARS) {
      return { field: `${term.years}y`, years: term.years };
    }
  }
  return null;
}

/**
 * Pure local builder for ZNS claim memos (`ZNS:claim:[<accessCode>:]<term>:<name>:<ua>`),
 * pricing summary, treasury address, and ZIP-321 payment URI.
 */
function buildClaimMemo(input) {
  if (!input || typeof input !== "object") {
    return { ok: false, reason: "invalid-name", detail: "Missing claim parameters" };
  }
  const network = chainToNetwork(input.chain);
  if (!network) {
    return { ok: false, reason: "unsupported-chain", detail: `Unsupported chain: ${String(input.chain)}` };
  }
  const normalizedName = normalizeZnsName(input.name);
  if (!normalizedName) {
    return {
      ok: false,
      reason: "invalid-name",
      detail: "ZNS names must be 1-63 lowercase letters and digits.",
    };
  }
  const ua = typeof input.ua === "string" ? input.ua.trim() : "";
  if (!isValidUnifiedAddress(ua)) {
    return {
      ok: false,
      reason: "invalid-address",
      detail: "Target address must be a valid Zcash Unified Address accepted by the ZNS mint.",
    };
  }
  const uaIsTestnet = ua.startsWith("utest1");
  if ((network === "testnet") !== uaIsTestnet) {
    return {
      ok: false,
      reason: "chain-mismatch",
      detail: `Target Unified Address does not match ${network}.`,
    };
  }
  const parsedTerm = parseTerm(input.term);
  if (!parsedTerm) {
    return {
      ok: false,
      reason: "invalid-term",
      detail: "Term must be { years: 1..99 } or \"forever\".",
    };
  }
  const rawCode = input.accessCode;
  let accessCode;
  if (rawCode !== undefined && rawCode !== null && rawCode !== "") {
    if (typeof rawCode !== "string" || !SIX_DIGITS_RE.test(rawCode.trim())) {
      return {
        ok: false,
        reason: "invalid-access-code",
        detail: "Access code must be 6 digits.",
      };
    }
    accessCode = rawCode.trim();
  }

  const memo =
    accessCode === undefined
      ? `ZNS:claim:${parsedTerm.field}:${normalizedName}:${ua}`
      : `ZNS:claim:${accessCode}:${parsedTerm.field}:${normalizedName}:${ua}`;

  if (Buffer.byteLength(memo, "utf8") > MAX_MEMO_BYTES) {
    return {
      ok: false,
      reason: "memo-too-long",
      detail: `Claim memo exceeds ${MAX_MEMO_BYTES} bytes.`,
    };
  }

  const annual = annualUsd(normalizedName);
  const forever = foreverUsd(normalizedName);
  const termUsd = parsedTerm.years === null ? forever : annual * parsedTerm.years;
  const treasuryAddress = ZNS_NETWORKS[network].treasuryAddress;

  let estimatedZats;
  let estimatedZec;
  if (typeof input.zecPriceUsd === "number" && Number.isFinite(input.zecPriceUsd) && input.zecPriceUsd > 0) {
    const zats = quoteZats(termUsd, ZATS_PER_ZEC / input.zecPriceUsd);
    if (isZats(zats)) {
      estimatedZats = zats;
      estimatedZec = encodeZec(zats);
    }
  }

  const zip321Uri = buildZip321Uri({
    address: treasuryAddress,
    amount: estimatedZec,
    memo,
  });

  const out = {
    ok: true,
    memo,
    treasuryAddress,
    normalizedName,
    termField: parsedTerm.field,
    network,
    annualUsd: annual,
    foreverUsd: forever,
    termUsd,
    zip321Uri,
  };
  if (estimatedZats !== undefined) {
    out.estimatedZats = estimatedZats;
    out.estimatedZec = estimatedZec;
  }
  return out;
}

function normalizeRegistration(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = typeof raw.name === "string" ? raw.name : "";
  const address = typeof raw.address === "string" ? raw.address : "";
  if (!name || !address) return null;
  const lastAction =
    typeof raw.last_action === "string"
      ? raw.last_action
      : typeof raw.lastAction === "string"
        ? raw.lastAction
        : "claim";
  return {
    name,
    address,
    txid: typeof raw.txid === "string" ? raw.txid : "",
    height: typeof raw.height === "number" && Number.isFinite(raw.height) ? raw.height : 0,
    lastAction: ZNS_ACTION_SET.has(lastAction) ? lastAction : "claim",
    expiresAt:
      typeof raw.expires_at === "string"
        ? raw.expires_at
        : typeof raw.expiresAt === "string"
          ? raw.expiresAt
          : "none",
  };
}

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
 * Creates a privacy-preserving ZNS JSON-RPC transport with TTL caching,
 * in-flight promise deduplication, endpoint failover, and bounded batch
 * concurrency.
 */
function createZnsTransport({
  getMixnetIntent,
  getMixnetStatus,
  mixnetHttpPost,
  fetchImpl = fetch,
  now = Date.now,
  cacheTtlMs = CACHE_TTL_MS,
  nymTimeoutMs = NYM_TIMEOUT_MS,
  clearnetTimeoutMs = CLEARNET_TIMEOUT_MS,
  maxCacheEntries = MAX_CACHE_ENTRIES,
  networks = ZNS_NETWORKS,
  onTransportEvent = null,
}) {
  const cache = new Map();
  const inFlight = new Map();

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

  function notify(level, text) {
    if (typeof onTransportEvent === "function") {
      try {
        onTransportEvent(level, text);
      } catch {
        // Journaling must never break a lookup.
      }
    }
  }

  async function postOverNym(url, body) {
    if (typeof mixnetHttpPost !== "function") {
      return { ok: false, retryable: false, reason: "mixnet-not-ready", detail: "mixnet_http_post unavailable" };
    }
    try {
      const rawJson = await mixnetHttpPost(url, "application/json", body, nymTimeoutMs);
      let envelope;
      try {
        envelope = typeof rawJson === "string" ? JSON.parse(rawJson) : rawJson;
      } catch (e) {
        return {
          ok: false,
          retryable: true,
          reason: "mixnet-error",
          detail: `invalid native JSON envelope: ${errorMessage(e)}`,
        };
      }
      const status = envelope && typeof envelope.status === "number" ? envelope.status : 0;
      const respBody = envelope && typeof envelope.body === "string" ? envelope.body : "";
      if (status >= 500 || status === 0) {
        return { ok: false, retryable: true, reason: "mixnet-error", detail: `ZNS HTTP ${status}` };
      }
      if (status < 200 || status >= 300) {
        return { ok: false, retryable: false, reason: "mixnet-error", detail: `ZNS HTTP ${status}` };
      }
      let rpc;
      try {
        rpc = JSON.parse(respBody);
      } catch (e) {
        return { ok: false, retryable: true, reason: "mixnet-error", detail: `invalid ZNS JSON: ${errorMessage(e)}` };
      }
      if (rpc && rpc.error) {
        return {
          ok: false,
          retryable: false,
          reason: "mixnet-error",
          detail: `ZNS RPC error ${rpc.error.code}: ${rpc.error.message}`,
        };
      }
      return { ok: true, result: rpc ? rpc.result : undefined };
    } catch (err) {
      if (isMixnetNotReadyError(err)) {
        return { ok: false, retryable: false, reason: "mixnet-not-ready", detail: errorMessage(err) };
      }
      return { ok: false, retryable: true, reason: "mixnet-error", detail: errorMessage(err) };
    }
  }

  async function postOverClearnet(url, body) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), clearnetTimeoutMs) : null;
    try {
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        ...(controller ? { signal: controller.signal } : {}),
      });
      if (!res.ok) {
        return {
          ok: false,
          retryable: res.status >= 500,
          reason: "network",
          detail: `ZNS HTTP ${res.status}`,
        };
      }
      const rpc = await res.json();
      if (rpc && rpc.error) {
        return {
          ok: false,
          retryable: false,
          reason: "network",
          detail: `ZNS RPC error ${rpc.error.code}: ${rpc.error.message}`,
        };
      }
      return { ok: true, result: rpc ? rpc.result : undefined };
    } catch (err) {
      return { ok: false, retryable: true, reason: "network", detail: errorMessage(err) };
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }

  /**
   * Executes a single ZNS JSON-RPC 2.0 POST call with failover across the
   * network's configured URLs. Strictly enforces Mixnet Mode fail-closed
   * privacy: `fetchImpl` is unreachable whenever `activeTransport() === "nym"`.
   */
  async function rpc(network, method, params) {
    const transport = activeTransport();
    const netCfg = networks[network];
    if (!netCfg || !Array.isArray(netCfg.urls) || netCfg.urls.length === 0) {
      return { ok: false, reason: "unsupported-chain", transport, detail: `No endpoints for ${network}` };
    }

    if (transport === "nym") {
      if (typeof getMixnetStatus === "function") {
        const status = await getMixnetStatus();
        if (!status || !status.ready) {
          const stateLabel = status && status.state ? status.state : "not ready";
          return {
            ok: false,
            reason: "mixnet-not-ready",
            transport: "nym",
            detail: `Nym mixnet is ${stateLabel}`,
          };
        }
      }
      if (typeof mixnetHttpPost !== "function") {
        return {
          ok: false,
          reason: "mixnet-not-ready",
          transport: "nym",
          detail: "Native mixnet POST bridge is unavailable",
        };
      }
    }

    // Fixed JSON-RPC id=1 matches zns-resolver privacy design (avoids call-count fingerprinting).
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: params || {} });
    let lastFailure = null;
    for (const url of netCfg.urls) {
      const attempt = transport === "nym" ? await postOverNym(url, body) : await postOverClearnet(url, body);
      if (attempt.ok) {
        if (transport === "nym") notify("info", `ZNS ${method} answered over the mixnet`);
        return { ok: true, result: attempt.result, transport };
      }
      lastFailure = attempt;
      if (!attempt.retryable) break;
    }

    const reason =
      lastFailure && lastFailure.reason ? lastFailure.reason : transport === "nym" ? "mixnet-error" : "network";
    const detail = lastFailure && lastFailure.detail ? lastFailure.detail : "ZNS request failed";
    if (transport === "nym") notify("warn", `ZNS ${method} failed over mixnet: ${detail}`);
    return { ok: false, reason, transport, detail };
  }

  function withDedup(key, fresh, factory) {
    if (!fresh && inFlight.has(key)) return inFlight.get(key);
    const promise = Promise.resolve()
      .then(factory)
      .finally(() => {
        if (inFlight.get(key) === promise) inFlight.delete(key);
      });
    if (!fresh) inFlight.set(key, promise);
    return promise;
  }

  async function resolveName(rawName, chain, opts = {}) {
    const transport = activeTransport();
    const normalized = normalizeZnsName(rawName);
    if (!normalized) {
      return { ok: false, reason: "invalid-name", transport };
    }
    const network = chainToNetwork(chain);
    if (!network) {
      return { ok: false, reason: "unsupported-chain", transport };
    }
    const fresh = Boolean(opts && opts.fresh);
    const cacheKey = `resolve:${transport}:${network}:${normalized}`;
    if (!fresh) {
      const cached = readCache(cacheKey);
      if (cached) return { ...cached, cached: true };
    }

    return withDedup(cacheKey, fresh, async () => {
      const res = await rpc(network, "resolve", { query: normalized });
      if (!res.ok) {
        return { ok: false, reason: res.reason, transport: res.transport, detail: res.detail };
      }
      const resolvedAt = now();
      if (!res.result) {
        const notFound = { ok: false, reason: "not-found", transport: res.transport };
        writeCache(cacheKey, notFound);
        return { ...notFound, cached: false };
      }
      const reg = normalizeRegistration(res.result);
      if (!reg) {
        const notFound = { ok: false, reason: "not-found", transport: res.transport };
        writeCache(cacheKey, notFound);
        return { ...notFound, cached: false };
      }
      const found = {
        ok: true,
        address: reg.address,
        name: reg.name,
        txid: reg.txid,
        height: reg.height,
        expiresAt: reg.expiresAt,
        transport: res.transport,
        resolvedAt,
      };
      writeCache(cacheKey, found);
      return { ...found, cached: false };
    });
  }

  async function checkAvailability(rawName, chain, opts = {}) {
    const transport = activeTransport();
    const normalized = normalizeZnsName(rawName);
    if (!normalized) {
      return { ok: false, reason: "invalid-name", transport };
    }
    const network = chainToNetwork(chain);
    if (!network) {
      return { ok: false, reason: "unsupported-chain", transport };
    }

    const resolved = await resolveName(normalized, chain, opts);
    const annual = annualUsd(normalized);
    const forever = foreverUsd(normalized);
    const treasuryAddress = networks[network].treasuryAddress;
    const checkedAt = now();

    if (resolved.ok) {
      return {
        ok: true,
        name: normalized,
        available: false,
        currentOwner: resolved.address,
        expiresAt: resolved.expiresAt,
        annualUsd: annual,
        foreverUsd: forever,
        treasuryAddress,
        network,
        transport: resolved.transport,
        cached: Boolean(resolved.cached),
        checkedAt,
      };
    }

    if (resolved.reason === "not-found") {
      return {
        ok: true,
        name: normalized,
        available: true,
        annualUsd: annual,
        foreverUsd: forever,
        treasuryAddress,
        network,
        transport: resolved.transport,
        cached: Boolean(resolved.cached),
        checkedAt,
      };
    }

    return {
      ok: false,
      reason: resolved.reason,
      transport: resolved.transport,
      detail: resolved.detail,
    };
  }

  async function reverseLookup(rawAddress, chain, opts = {}) {
    const transport = activeTransport();
    const network = chainToNetwork(chain);
    if (!network) {
      return { ok: false, reason: "unsupported-chain", transport };
    }
    const address = typeof rawAddress === "string" ? rawAddress.trim() : "";
    if (!isPlausibleUnifiedAddressForChain(address, chain)) {
      return { ok: false, reason: "invalid-address", transport };
    }

    const fresh = Boolean(opts && opts.fresh);
    const limit = Number.isInteger(opts && opts.limit) ? Math.min(Math.max(1, opts.limit), 500) : 50;
    const offset = Number.isInteger(opts && opts.offset) ? Math.max(0, opts.offset) : 0;
    const cacheKey = `reverse:${transport}:${network}:${address}:${limit}:${offset}`;

    if (!fresh) {
      const cached = readCache(cacheKey);
      if (cached) {
        return {
          ...cached,
          names: cached.names.map((item) => ({ ...item })),
          cached: true,
        };
      }
    }

    return withDedup(cacheKey, fresh, async () => {
      const res = await rpc(network, "reverse_lookup", { address, limit, offset });
      if (!res.ok) {
        return { ok: false, reason: res.reason, transport: res.transport, detail: res.detail };
      }
      const rawItems = Array.isArray(res.result && res.result.items)
        ? res.result.items
        : Array.isArray(res.result)
          ? res.result
          : [];
      const names = rawItems.map(normalizeRegistration).filter(Boolean);
      const total =
        res.result && typeof res.result.total === "number" && Number.isFinite(res.result.total)
          ? res.result.total
          : names.length;
      const entry = {
        ok: true,
        address,
        names,
        total,
        transport: res.transport,
        resolvedAt: now(),
      };
      writeCache(cacheKey, entry);
      return {
        ...entry,
        names: entry.names.map((item) => ({ ...item })),
        cached: false,
      };
    });
  }

  async function reverseLookupBatch(addresses, chain, opts = {}) {
    const transport = activeTransport();
    if (!Array.isArray(addresses)) {
      return { ok: false, reason: "invalid-input", transport, detail: "addresses must be an array" };
    }
    const network = chainToNetwork(chain);
    if (!network) {
      return { ok: false, reason: "unsupported-chain", transport };
    }

    const fresh = Boolean(opts && opts.fresh);
    const requestedConcurrency =
      Number.isInteger(opts && opts.concurrency) && opts.concurrency > 0 ? opts.concurrency : DEFAULT_BATCH_CONCURRENCY;
    const concurrency = Math.min(requestedConcurrency, MAX_BATCH_CONCURRENCY);

    // Deduplicate and bound batch size.
    const unique = [];
    const seen = new Set();
    for (const raw of addresses) {
      if (typeof raw !== "string") continue;
      const trimmed = raw.trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      unique.push(trimmed);
      if (unique.length >= MAX_BATCH_ADDRESSES) break;
    }

    const results = Object.create(null);
    const errors = Object.create(null);
    const toFetch = [];
    let cachedCount = 0;

    for (const addr of unique) {
      if (!isPlausibleUnifiedAddressForChain(addr, chain)) {
        // Transparent/Sapling/other-chain addresses cannot own ZNS names.
        results[addr] = [];
        continue;
      }
      const cacheKey = `reverse:${transport}:${network}:${addr}:50:0`;
      if (!fresh) {
        const cached = readCache(cacheKey);
        if (cached) {
          results[addr] = cached.names.map((item) => ({ ...item }));
          cachedCount += 1;
          continue;
        }
      }
      toFetch.push(addr);
    }

    if (toFetch.length === 0) {
      return {
        ok: true,
        results: { ...results },
        transport,
        cachedCount,
        fetchedCount: 0,
        resolvedAt: now(),
      };
    }

    // Fail fast once if Mixnet Mode is ON and Nym isn't ready yet.
    if (transport === "nym" && typeof getMixnetStatus === "function") {
      const status = await getMixnetStatus();
      if (!status || !status.ready) {
        const stateLabel = status && status.state ? status.state : "not ready";
        return {
          ok: false,
          reason: "mixnet-not-ready",
          transport: "nym",
          detail: `Nym mixnet is ${stateLabel}`,
        };
      }
    }

    let nextIdx = 0;
    let fetchedCount = 0;
    let abortedNotReady = null;
    let errorCount = 0;
    let lastErrorDetail = null;

    async function worker() {
      while (nextIdx < toFetch.length && !abortedNotReady) {
        const idx = nextIdx;
        nextIdx += 1;
        const addr = toFetch[idx];
        const res = await reverseLookup(addr, chain, { fresh });
        if (res.ok) {
          results[addr] = res.names;
          fetchedCount += 1;
        } else if (res.reason === "mixnet-not-ready") {
          abortedNotReady = res;
          return;
        } else {
          results[addr] = [];
          errors[addr] = res.detail || res.reason;
          errorCount += 1;
          lastErrorDetail = res.detail || res.reason;
        }
      }
    }

    const workerCount = Math.min(concurrency, toFetch.length);
    await Promise.all(Array.from({ length: workerCount }, () => worker()));

    if (abortedNotReady) {
      return {
        ok: false,
        reason: "mixnet-not-ready",
        transport: "nym",
        detail: abortedNotReady.detail,
      };
    }

    if (fetchedCount === 0 && cachedCount === 0 && errorCount > 0) {
      return {
        ok: false,
        reason: transport === "nym" ? "mixnet-error" : "network",
        transport,
        detail: lastErrorDetail || "All reverse lookups failed",
      };
    }

    const out = {
      ok: true,
      results: { ...results },
      transport,
      cachedCount,
      fetchedCount,
      resolvedAt: now(),
    };
    if (errorCount > 0) {
      out.errors = { ...errors };
    }
    return out;
  }

  async function verifyRegistry(chain) {
    const transport = activeTransport();
    const network = chainToNetwork(chain);
    if (!network) return { ok: false, reason: "unsupported-chain", transport };
    const res = await rpc(network, "status", {});
    if (!res.ok) return res;
    const expected = networks[network].viewingKey;
    const actual = res.result && (res.result.viewing_key || res.result.viewingKey);
    if (actual !== expected) {
      return {
        ok: false,
        reason: transport === "nym" ? "mixnet-error" : "network",
        transport,
        detail: "ZNS resolver viewing key mismatch",
      };
    }
    return {
      ok: true,
      syncedHeight: res.result.synced_height ?? res.result.syncedHeight ?? 0,
      viewingKey: actual,
      transport: res.transport,
    };
  }

  function clearCache() {
    cache.clear();
  }

  return {
    resolveName,
    checkAvailability,
    reverseLookup,
    reverseLookupBatch,
    verifyRegistry,
    clearCache,
  };
}

module.exports = {
  ZNS_NETWORKS,
  ZNS_PRICING,
  ZNS_ACTIONS,
  CACHE_TTL_MS,
  NYM_TIMEOUT_MS,
  CLEARNET_TIMEOUT_MS,
  MAX_BATCH_ADDRESSES,
  DEFAULT_BATCH_CONCURRENCY,
  MAX_BATCH_CONCURRENCY,
  chainToNetwork,
  normalizeZnsName,
  isValidUnifiedAddress,
  isPlausibleUnifiedAddressForChain,
  annualUsd,
  foreverUsd,
  quoteZats,
  encodeZec,
  buildZip321Uri,
  buildClaimMemo,
  normalizeRegistration,
  isMixnetNotReadyError,
  createZnsTransport,
};
