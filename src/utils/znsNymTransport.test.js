// Main-process ZNS Nym JSON-RPC transport, availability, reverse lookup batching,
// and mint claim memo tests. Runs directly against public/znsNymTransport.js
// with injected Nym / clearnet transports and deterministic clocks.
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs");
const path = require("path");
const { bech32m } = require("bech32");
const {
  ZNS_NETWORKS,
  CACHE_TTL_MS,
  normalizeZnsName,
  isValidUnifiedAddress,
  annualUsd,
  foreverUsd,
  quoteZats,
  buildClaimMemo,
  createZnsTransport,
} = require("../../public/znsNymTransport");

// Deterministic synthetic bech32m UAs (61 bytes = Orchard-only UA length: 106 main, 110 test).
function makeSyntheticUa(prefix, fillByte) {
  return bech32m.encode(prefix, bech32m.toWords(Buffer.alloc(61, fillByte)), 1000);
}

const MAIN_UA_1 = makeSyntheticUa("u", 0x11);
const MAIN_UA_2 = makeSyntheticUa("u", 0x22);
const MAIN_UA_3 = makeSyntheticUa("u", 0x33);
const MAIN_UA_4 = makeSyntheticUa("u", 0x44);
const TEST_UA_1 = makeSyntheticUa("utest", 0x55);

const rpcOk = (result) => JSON.stringify({ status: 200, body: JSON.stringify({ jsonrpc: "2.0", id: 1, result }) });
const httpEnvelope = (status, body) => JSON.stringify({ status, body });

const clearnetOk = (result) => ({
  ok: true,
  status: 200,
  json: async () => ({ jsonrpc: "2.0", id: 1, result }),
});

describe("znsNymTransport — pure protocol & claim memo helpers", () => {
  test("normalizes ZNS names and .zcash/.zec aliases while rejecting invalid labels", () => {
    expect(normalizeZnsName("  Alice.ZCASH ")).toBe("alice");
    expect(normalizeZnsName("Bob123.zec")).toBe("bob123");
    expect(normalizeZnsName("charlie")).toBe("charlie");
    expect(normalizeZnsName("alice.com")).toBeNull();
    expect(normalizeZnsName("bad_name")).toBeNull();
    expect(normalizeZnsName("")).toBeNull();
    expect(normalizeZnsName("a".repeat(64))).toBeNull();
    expect(normalizeZnsName("a".repeat(63))).toBe("a".repeat(63));
  });

  test("computes exact zns-resolver v0.19 USD pricing tiers and zats quotes", () => {
    expect(annualUsd("a")).toBe(12480);
    expect(foreverUsd("a")).toBe(49920);
    expect(annualUsd("alice")).toBe(188);
    expect(foreverUsd("alice")).toBe(752);
    expect(annualUsd("longname123")).toBe(18);
    expect(foreverUsd("longname123")).toBe(72);
    expect(quoteZats(18, 2_500_000)).toBe(45_000_000);
  });

  test("validates synthetic bech32m Unified Addresses", () => {
    expect(isValidUnifiedAddress(MAIN_UA_1)).toBe(true);
    expect(isValidUnifiedAddress(TEST_UA_1)).toBe(true);
    expect(isValidUnifiedAddress("t1abc123")).toBe(false);
    expect(isValidUnifiedAddress(MAIN_UA_1.slice(0, -1) + "q")).toBe(false);
  });

  test("builds canonical mainnet and testnet claim memos + ZIP-321 URIs", () => {
    const main = buildClaimMemo({
      name: "Alice.zcash",
      ua: MAIN_UA_1,
      term: { years: 1 },
      chain: "main",
      zecPriceUsd: 40,
    });
    expect(main.ok).toBe(true);
    expect(main.normalizedName).toBe("alice");
    expect(main.memo).toBe(`ZNS:claim:1y:alice:${MAIN_UA_1}`);
    expect(main.treasuryAddress).toBe(ZNS_NETWORKS.mainnet.treasuryAddress);
    expect(main.annualUsd).toBe(188);
    expect(main.foreverUsd).toBe(752);
    expect(main.termUsd).toBe(188);
    expect(main.estimatedZats).toBe(470_000_000);
    expect(main.estimatedZec).toBe("4.7");
    expect(main.zip321Uri).toContain(`zcash:${ZNS_NETWORKS.mainnet.treasuryAddress}?amount=4.7&memo=`);

    const protectedForever = buildClaimMemo({
      name: "bob.zec",
      ua: TEST_UA_1,
      term: "forever",
      chain: "test",
      accessCode: "042069",
    });
    expect(protectedForever.ok).toBe(true);
    expect(protectedForever.memo).toBe(`ZNS:claim:042069:forever:bob:${TEST_UA_1}`);
    expect(protectedForever.treasuryAddress).toBe(ZNS_NETWORKS.testnet.treasuryAddress);
    expect(protectedForever.network).toBe("testnet");
    expect(protectedForever.termUsd).toBe(foreverUsd("bob"));
  });

  test("rejects mismatched chain, invalid terms, and bad access codes in buildClaimMemo", () => {
    expect(buildClaimMemo({ name: "alice", ua: TEST_UA_1, term: { years: 1 }, chain: "main" })).toMatchObject({
      ok: false,
      reason: "chain-mismatch",
    });
    expect(buildClaimMemo({ name: "alice", ua: MAIN_UA_1, term: { years: 1 }, chain: "test" })).toMatchObject({
      ok: false,
      reason: "chain-mismatch",
    });
    expect(buildClaimMemo({ name: "alice", ua: MAIN_UA_1, term: { years: 0 }, chain: "main" })).toMatchObject({
      ok: false,
      reason: "invalid-term",
    });
    expect(buildClaimMemo({ name: "alice", ua: MAIN_UA_1, term: { years: 100 }, chain: "main" })).toMatchObject({
      ok: false,
      reason: "invalid-term",
    });
    expect(
      buildClaimMemo({ name: "alice", ua: MAIN_UA_1, term: "forever", chain: "main", accessCode: "12345" }),
    ).toMatchObject({
      ok: false,
      reason: "invalid-access-code",
    });
    expect(buildClaimMemo({ name: "alice", ua: MAIN_UA_1, term: "forever", chain: "regtest" })).toMatchObject({
      ok: false,
      reason: "unsupported-chain",
    });
  });
});

describe("znsNymTransport — Nym POST routing, failover & fail-closed privacy", () => {
  test("routes resolveName over Nym POST and never touches clearnet fetch while Mixnet Mode is ON", async () => {
    const mixnetHttpPost = jest.fn().mockResolvedValue(
      rpcOk({
        name: "alice",
        address: MAIN_UA_1,
        txid: "a".repeat(64),
        height: 3600000,
        last_action: "claim",
        expires_at: "1826081364",
      }),
    );
    const fetchImpl = jest.fn();
    const transport = createZnsTransport({
      getMixnetIntent: () => "on",
      getMixnetStatus: async () => ({ ready: true, state: "ready" }),
      mixnetHttpPost,
      fetchImpl,
      now: () => 10_000,
    });

    const res = await transport.resolveName("Alice.zcash", "main");
    expect(res).toEqual({
      ok: true,
      address: MAIN_UA_1,
      name: "alice",
      txid: "a".repeat(64),
      height: 3600000,
      expiresAt: "1826081364",
      transport: "nym",
      cached: false,
      resolvedAt: 10_000,
    });
    expect(mixnetHttpPost).toHaveBeenCalledTimes(1);
    expect(mixnetHttpPost).toHaveBeenCalledWith(
      "https://main.zcashnames.com",
      "application/json",
      JSON.stringify({ jsonrpc: "2.0", id: 1, method: "resolve", params: { query: "alice" } }),
      expect.any(Number),
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test("fails over from primary to secondary mainnet URL over Nym on HTTP 503 or transport failure", async () => {
    const mixnetHttpPost = jest
      .fn()
      .mockResolvedValueOnce(httpEnvelope(503, "Service Unavailable"))
      .mockResolvedValueOnce(
        rpcOk({
          name: "alice",
          address: MAIN_UA_1,
          txid: "b".repeat(64),
          height: 3600001,
          last_action: "claim",
          expires_at: "none",
        }),
      );
    const fetchImpl = jest.fn();
    const transport = createZnsTransport({
      getMixnetIntent: () => "on",
      getMixnetStatus: async () => ({ ready: true, state: "ready" }),
      mixnetHttpPost,
      fetchImpl,
      now: () => 20_000,
    });

    const res = await transport.resolveName("alice", "main");
    expect(res.ok).toBe(true);
    expect(res.address).toBe(MAIN_UA_1);
    expect(res.transport).toBe("nym");
    expect(mixnetHttpPost.mock.calls.map(([url]) => url)).toEqual([
      "https://main.zcashnames.com",
      "https://light.zcash.me/zns-mainnet",
    ]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test("fails closed with mixnet-not-ready when Mixnet Mode is ON and Nym is bootstrapping — never leaks clearnet", async () => {
    const mixnetHttpPost = jest.fn();
    const fetchImpl = jest.fn();
    const transport = createZnsTransport({
      getMixnetIntent: () => "on",
      getMixnetStatus: async () => ({ ready: false, state: "starting" }),
      mixnetHttpPost,
      fetchImpl,
    });

    const resolveRes = await transport.resolveName("alice", "main");
    expect(resolveRes).toMatchObject({ ok: false, reason: "mixnet-not-ready", transport: "nym" });

    const availRes = await transport.checkAvailability("alice", "main");
    expect(availRes).toMatchObject({ ok: false, reason: "mixnet-not-ready", transport: "nym" });

    const revRes = await transport.reverseLookup(MAIN_UA_1, "main");
    expect(revRes).toMatchObject({ ok: false, reason: "mixnet-not-ready", transport: "nym" });

    const batchRes = await transport.reverseLookupBatch([MAIN_UA_1, MAIN_UA_2], "main");
    expect(batchRes).toMatchObject({ ok: false, reason: "mixnet-not-ready", transport: "nym" });

    expect(mixnetHttpPost).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test("classifies SenderExposed / uninitialized native error as mixnet-not-ready without retrying or leaking clearnet", async () => {
    const mixnetHttpPost = jest.fn().mockRejectedValue(new Error("Error: read: SenderExposed: mixnet off"));
    const fetchImpl = jest.fn();
    const transport = createZnsTransport({
      getMixnetIntent: () => "on",
      getMixnetStatus: async () => ({ ready: true, state: "ready" }),
      mixnetHttpPost,
      fetchImpl,
    });

    const res = await transport.resolveName("alice", "main");
    expect(res).toMatchObject({ ok: false, reason: "mixnet-not-ready", transport: "nym" });
    expect(mixnetHttpPost).toHaveBeenCalledTimes(1);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test("uses clearnet HTTPS and tags transport='clearnet' ONLY when Mixnet Mode is explicitly OFF", async () => {
    const mixnetHttpPost = jest.fn();
    const fetchImpl = jest.fn().mockResolvedValue(
      clearnetOk({
        name: "almatymeetup",
        address: TEST_UA_1,
        txid: "c".repeat(64),
        height: 4756701,
        last_action: "claim",
        expires_at: "1829098142",
      }),
    );
    const transport = createZnsTransport({
      getMixnetIntent: () => "off",
      getMixnetStatus: async () => ({ ready: false, state: "switched_off" }),
      mixnetHttpPost,
      fetchImpl,
      now: () => 30_000,
    });

    const res = await transport.resolveName("almatymeetup", "test");
    expect(res).toMatchObject({
      ok: true,
      address: TEST_UA_1,
      name: "almatymeetup",
      transport: "clearnet",
      cached: false,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toBe("https://light.zcash.me/zns-testnet");
    expect(mixnetHttpPost).not.toHaveBeenCalled();
  });

  test("isolates Nym and clearnet caches so clearnet results never masquerade as Nym when Mixnet turns ON", async () => {
    let intent = "off";
    const fetchImpl = jest.fn().mockResolvedValue(
      clearnetOk({
        name: "alice",
        address: MAIN_UA_1,
        txid: "a".repeat(64),
        height: 100,
        last_action: "claim",
        expires_at: "none",
      }),
    );
    const mixnetHttpPost = jest.fn().mockResolvedValue(
      rpcOk({
        name: "alice",
        address: MAIN_UA_2,
        txid: "b".repeat(64),
        height: 101,
        last_action: "update",
        expires_at: "none",
      }),
    );
    const transport = createZnsTransport({
      getMixnetIntent: () => intent,
      getMixnetStatus: async () => ({ ready: intent === "on", state: intent === "on" ? "ready" : "switched_off" }),
      mixnetHttpPost,
      fetchImpl,
      now: () => 1000,
    });

    const r1 = await transport.resolveName("alice", "main");
    expect(r1).toMatchObject({ ok: true, address: MAIN_UA_1, transport: "clearnet" });

    intent = "on";
    const r2 = await transport.resolveName("alice", "main");
    expect(r2).toMatchObject({ ok: true, address: MAIN_UA_2, transport: "nym", cached: false });
    expect(mixnetHttpPost).toHaveBeenCalledTimes(1);
  });
});

describe("znsNymTransport — caching, deduplication, availability & reverse lookup batching", () => {
  test("caches hits and not-found responses for TTL, supports fresh bypass, and deduplicates in-flight calls", async () => {
    let clock = 5000;
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    const mixnetHttpPost = jest.fn().mockImplementation(async () => {
      await gate;
      return rpcOk({
        name: "alice",
        address: MAIN_UA_1,
        txid: "a".repeat(64),
        height: 1,
        last_action: "claim",
        expires_at: "none",
      });
    });

    const transport = createZnsTransport({
      getMixnetIntent: () => "on",
      getMixnetStatus: async () => ({ ready: true, state: "ready" }),
      mixnetHttpPost,
      fetchImpl: jest.fn(),
      now: () => clock,
    });

    // Two concurrent calls share one Nym POST.
    const p1 = transport.resolveName("alice", "main");
    const p2 = transport.resolveName("alice", "main");
    release();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.ok && r2.ok).toBe(true);
    expect(mixnetHttpPost).toHaveBeenCalledTimes(1);

    // Inside TTL -> cache hit.
    clock += CACHE_TTL_MS - 1;
    const r3 = await transport.resolveName("alice", "main");
    expect(r3.cached).toBe(true);
    expect(mixnetHttpPost).toHaveBeenCalledTimes(1);

    // Fresh bypass forces new network call.
    const r4 = await transport.resolveName("alice", "main", { fresh: true });
    expect(r4.cached).toBe(false);
    expect(mixnetHttpPost).toHaveBeenCalledTimes(2);

    // Past TTL -> expires and refetches.
    clock += CACHE_TTL_MS + 1;
    const r5 = await transport.resolveName("alice", "main");
    expect(r5.cached).toBe(false);
    expect(mixnetHttpPost).toHaveBeenCalledTimes(3);
  });

  test("checkAvailability reports available vs taken with pricing and treasury address", async () => {
    const mixnetHttpPost = jest
      .fn()
      .mockResolvedValueOnce(rpcOk(null))
      .mockResolvedValueOnce(
        rpcOk({
          name: "taken",
          address: MAIN_UA_1,
          txid: "d".repeat(64),
          height: 3600002,
          last_action: "claim",
          expires_at: "1900000000",
        }),
      );
    const transport = createZnsTransport({
      getMixnetIntent: () => "on",
      getMixnetStatus: async () => ({ ready: true, state: "ready" }),
      mixnetHttpPost,
      fetchImpl: jest.fn(),
      now: () => 99_000,
    });

    const free = await transport.checkAvailability("freename.zcash", "main");
    expect(free).toMatchObject({
      ok: true,
      name: "freename",
      available: true,
      annualUsd: 32,
      foreverUsd: 128,
      treasuryAddress: ZNS_NETWORKS.mainnet.treasuryAddress,
      network: "mainnet",
      transport: "nym",
    });

    const taken = await transport.checkAvailability("taken", "main");
    expect(taken).toMatchObject({
      ok: true,
      name: "taken",
      available: false,
      currentOwner: MAIN_UA_1,
      expiresAt: "1900000000",
      annualUsd: 188,
      foreverUsd: 752,
      transport: "nym",
    });
  });

  test("reverseLookupBatch deduplicates, skips non-UAs, bounds concurrency, and uses cache", async () => {
    let active = 0;
    let peak = 0;
    const mixnetHttpPost = jest.fn().mockImplementation(async (_url, _ct, body) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 15));
      active -= 1;
      const parsed = JSON.parse(body);
      const addr = parsed.params.address;
      const items =
        addr === MAIN_UA_1
          ? [
              {
                name: "alice",
                address: MAIN_UA_1,
                txid: "e".repeat(64),
                height: 10,
                last_action: "claim",
                expires_at: "none",
              },
            ]
          : [];
      return rpcOk({ items, total: items.length, limit: 50, offset: 0 });
    });

    const fetchImpl = jest.fn();
    const transport = createZnsTransport({
      getMixnetIntent: () => "on",
      getMixnetStatus: async () => ({ ready: true, state: "ready" }),
      mixnetHttpPost,
      fetchImpl,
      now: () => 50_000,
    });

    const batch = await transport.reverseLookupBatch(
      [MAIN_UA_1, MAIN_UA_1, MAIN_UA_2, MAIN_UA_3, MAIN_UA_4, "t1transparentnotua", ""],
      "main",
      { concurrency: 2 },
    );

    expect(batch.ok).toBe(true);
    expect(batch.transport).toBe("nym");
    expect(batch.fetchedCount).toBe(4);
    expect(batch.cachedCount).toBe(0);
    expect(peak).toBeLessThanOrEqual(2);
    expect(mixnetHttpPost).toHaveBeenCalledTimes(4);
    expect(batch.results[MAIN_UA_1]).toHaveLength(1);
    expect(batch.results[MAIN_UA_1][0].name).toBe("alice");
    expect(batch.results[MAIN_UA_1][0].lastAction).toBe("claim");
    expect(batch.results["t1transparentnotua"]).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();

    // Second batch hits cache without touching Nym.
    const batch2 = await transport.reverseLookupBatch([MAIN_UA_1, MAIN_UA_2], "main");
    expect(batch2.ok).toBe(true);
    expect(batch2.cachedCount).toBe(2);
    expect(batch2.fetchedCount).toBe(0);
    expect(mixnetHttpPost).toHaveBeenCalledTimes(4);
  });

  test("verifyRegistry validates server viewing key against ZNS_NETWORKS", async () => {
    const mixnetHttpPost = jest
      .fn()
      .mockResolvedValueOnce(
        rpcOk({ synced_height: 3689994, viewing_key: ZNS_NETWORKS.mainnet.viewingKey }),
      )
      .mockResolvedValueOnce(rpcOk({ synced_height: 3689994, viewing_key: "uview1wrongkey" }));

    const transport = createZnsTransport({
      getMixnetIntent: () => "on",
      getMixnetStatus: async () => ({ ready: true, state: "ready" }),
      mixnetHttpPost,
      fetchImpl: jest.fn(),
    });

    expect(await transport.verifyRegistry("main")).toMatchObject({ ok: true, syncedHeight: 3689994, transport: "nym" });
    expect(await transport.verifyRegistry("main")).toMatchObject({ ok: false, reason: "mixnet-error" });
  });
});

describe("Electron IPC allowlist & surface hygiene", () => {
  test("every zns:* and zcashme:* main handler is allowlisted in preload.js and raw mixnet_http_* is not exposed", () => {
    const repoRoot = path.join(__dirname, "..", "..");
    const electronSource = fs.readFileSync(path.join(repoRoot, "public", "electron.js"), "utf8");
    const preloadSource = fs.readFileSync(path.join(repoRoot, "public", "preload.js"), "utf8");

    const mainChannels = [...electronSource.matchAll(/ipcMain\.handle\("((?:zns|zcashme):[^"]+)"/g)].map((m) => m[1]);
    expect(mainChannels.length).toBeGreaterThanOrEqual(12);

    const allowBlock = preloadSource.slice(
      preloadSource.indexOf("const ALLOWED_INVOKE = new Set(["),
      preloadSource.indexOf("contextBridge.exposeInMainWorld"),
    );
    const allowedChannels = new Set([...allowBlock.matchAll(/"([^"]+)"/g)].map((m) => m[1]));

    const missing = mainChannels.filter((ch) => !allowedChannels.has(ch));
    expect(missing).toEqual([]);

    // Raw arbitrary-URL mixnet HTTP bridges must stay main-process only.
    expect(preloadSource).not.toContain("mixnet_http_get");
    expect(preloadSource).not.toContain("mixnet_http_post");

    // shell:openExternal must sanitize URLs with sanitizeHttpsUrl (not raw startsWith).
    const openExtStart = electronSource.indexOf('ipcMain.handle("shell:openExternal"');
    const openExtSnippet = electronSource.slice(openExtStart, openExtStart + 250);
    expect(openExtSnippet).toContain("sanitizeHttpsUrl(");
    expect(openExtSnippet).not.toContain('startsWith("https://")');
  });
});
