// Main-process Zcash.me lookup client, HTTPS link sanitization, Nym fail-closed
// routing, and CSP-safe avatar proxy tests.
/* eslint-disable @typescript-eslint/no-require-imports */
const {
  CACHE_TTL_MS,
  AVATAR_MAX_BYTES,
  MAX_ALLOWED_AVATARS,
  normalizeUsername,
  sanitizeHttpsUrl,
  sanitizeAvatarUrl,
  parseProfile,
  createZcashMeClient,
} = require("../../public/zcashMeClient");

const UNSAFE_JS_URL = `${"javascript"}:alert(1)`;

const SAMPLE_LIVE_PAYLOAD = {
  username: "yoshi",
  display_name: "Yoshi",
  address: "u1exampleaddressforunitestingonly0000000000000000000000000000000000000000000000000000000000000000000000",
  address_verified: true,
  zns_active: true,
  last_verified_at: "2025-10-23T10:58:54.721199+00:00",
  bio: "Zcash builder",
  location: "Cyberspace",
  profile_image_url: "https://cdn.zcash.me/avatars/yoshi.png",
  links: [
    { platform: "X", label: "yoshi_v1", url: "https://x.com/yoshi_v1" },
    { platform: "Evil1", label: "xss", url: UNSAFE_JS_URL },
    { platform: "Evil2", label: "http", url: "http://insecure.example.com" },
    { platform: "Evil3", label: "data", url: "data:text/html,<script>alert(1)</script>" },
    { platform: "Evil4", label: "creds", url: "https://user:pass@evil.example.com/phish" },
    { platform: "Evil5", label: "ctrl", url: "https://evil.example.com/\nheader" },
    { platform: "GitHub", label: "yoshi", url: "https://github.com/yoshi" },
  ],
};

describe("zcashMeClient — username & URL sanitization", () => {
  test("normalizes handles, slash handles, @handles, and .zcash/.zec aliases while blocking traversal", () => {
    expect(normalizeUsername("Yoshi")).toBe("yoshi");
    expect(normalizeUsername("/yoshi")).toBe("yoshi");
    expect(normalizeUsername("@yoshi")).toBe("yoshi");
    expect(normalizeUsername("yoshi.zcash")).toBe("yoshi");
    expect(normalizeUsername("YOSHI.ZEC")).toBe("yoshi");
    expect(normalizeUsername("../admin")).toBeNull();
    expect(normalizeUsername("foo/bar")).toBeNull();
    expect(normalizeUsername("alice?x=1")).toBeNull();
    expect(normalizeUsername(".hidden")).toBeNull();
    expect(normalizeUsername("")).toBeNull();
  });

  test("strictly enforces https:// URLs without credentials or control characters", () => {
    expect(sanitizeHttpsUrl("https://x.com/yoshi_v1")).toBe("https://x.com/yoshi_v1");
    expect(sanitizeHttpsUrl("http://x.com/yoshi_v1")).toBeNull();
    expect(sanitizeHttpsUrl(UNSAFE_JS_URL)).toBeNull();
    expect(sanitizeHttpsUrl("data:image/png;base64,AAAA")).toBeNull();
    expect(sanitizeHttpsUrl("file:///etc/passwd")).toBeNull();
    expect(sanitizeHttpsUrl("https://admin:secret@example.com")).toBeNull();
    expect(sanitizeHttpsUrl("https://example.com/\r\nfoo")).toBeNull();
  });

  test("parses snake_case API payload and strips all unsafe social links", () => {
    const profile = parseProfile(SAMPLE_LIVE_PAYLOAD, "yoshi");
    expect(profile).toEqual({
      username: "yoshi",
      displayName: "Yoshi",
      address: SAMPLE_LIVE_PAYLOAD.address,
      addressVerified: true,
      znsActive: true,
      lastVerifiedAt: "2025-10-23T10:58:54.721199+00:00",
      bio: "Zcash builder",
      location: "Cyberspace",
      profileImageUrl: "https://cdn.zcash.me/avatars/yoshi.png",
      links: [
        { platform: "X", label: "yoshi_v1", url: "https://x.com/yoshi_v1" },
        { platform: "GitHub", label: "yoshi", url: "https://github.com/yoshi" },
      ],
    });
  });

  test("drops unsafe profile_image_url values including localhost and IP literals", () => {
    for (const bad of [
      UNSAFE_JS_URL,
      "https://localhost/avatar.png",
      "https://myhost.local/avatar.png",
      "https://127.0.0.1/avatar.png",
      "https://169.254.169.254/latest/meta-data/",
      "https://[::1]/avatar.png",
      "http://cdn.zcash.me/avatar.png",
    ]) {
      expect(sanitizeAvatarUrl(bad)).toBeNull();
      const profile = parseProfile({ ...SAMPLE_LIVE_PAYLOAD, profile_image_url: bad }, "yoshi");
      expect(profile.profileImageUrl).toBeNull();
    }
    expect(sanitizeAvatarUrl("https://cdn.zcash.me/avatars/yoshi.png")).toBe(
      "https://cdn.zcash.me/avatars/yoshi.png",
    );
  });

  test("strips ALL control characters across profile text fields", () => {
    const profile = parseProfile(
      {
        ...SAMPLE_LIVE_PAYLOAD,
        display_name: "\u0000Yo\u001bshi\r\n\u007f",
        bio: "line1\u0000\u0007line2\u001b[31m\nend",
        location: "\u0001Earth\u0002",
        links: [{ platform: "X\u0000\u001b", label: "yo\u0000shi\r\n1", url: "https://x.com/yoshi_v1" }],
      },
      "yoshi",
    );
    expect(profile.displayName).toBe("Yoshi");
    expect(profile.bio).toBe("line1line2[31mend");
    expect(profile.location).toBe("Earth");
    expect(profile.links[0]).toEqual({ platform: "X", label: "yoshi1", url: "https://x.com/yoshi_v1" });
  });
});

describe("zcashMeClient — Nym GET routing, fail-closed privacy & caching", () => {
  test("fetches profile via native mixnet_http_get when Mixnet Mode is ON and never calls fetch", async () => {
    const mixnetHttpGet = jest
      .fn()
      .mockResolvedValue(JSON.stringify({ status: 200, body: JSON.stringify(SAMPLE_LIVE_PAYLOAD) }));
    const fetchImpl = jest.fn();
    const client = createZcashMeClient({
      getMixnetIntent: () => "on",
      getMixnetStatus: async () => ({ ready: true, state: "ready" }),
      mixnetHttpGet,
      fetchImpl,
      now: () => 12_000,
    });

    const res = await client.lookup("/Yoshi.zcash");
    expect(res.ok).toBe(true);
    expect(res.transport).toBe("nym");
    expect(res.cached).toBe(false);
    expect(res.fetchedAt).toBe(12_000);
    expect(res.profile.username).toBe("yoshi");
    expect(res.profile.addressVerified).toBe(true);
    expect(res.profile.links).toHaveLength(2);
    expect(mixnetHttpGet).toHaveBeenCalledWith("https://zcash.me/api/lookup/yoshi", expect.any(Number));
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test("fails closed with mixnet-not-ready when Mixnet Mode is ON and Nym is bootstrapping", async () => {
    const mixnetHttpGet = jest.fn();
    const fetchImpl = jest.fn();
    const client = createZcashMeClient({
      getMixnetIntent: () => "on",
      getMixnetStatus: async () => ({ ready: false, state: "starting" }),
      mixnetHttpGet,
      fetchImpl,
    });

    const res = await client.lookup("yoshi");
    expect(res).toMatchObject({ ok: false, reason: "mixnet-not-ready", transport: "nym" });
    expect(mixnetHttpGet).not.toHaveBeenCalled();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test("fails closed on SenderExposed / uninitialized native error without falling back to clearnet", async () => {
    const mixnetHttpGet = jest.fn().mockRejectedValue(new Error("Error: Lightclient is not initialized"));
    const fetchImpl = jest.fn();
    const client = createZcashMeClient({
      getMixnetIntent: () => "on",
      getMixnetStatus: async () => ({ ready: true, state: "ready" }),
      mixnetHttpGet,
      fetchImpl,
    });

    const res = await client.lookup("yoshi");
    expect(res).toMatchObject({ ok: false, reason: "mixnet-not-ready", transport: "nym" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  test("handles 404 not-found and caches negative response for TTL", async () => {
    let clock = 1000;
    const mixnetHttpGet = jest
      .fn()
      .mockResolvedValue(JSON.stringify({ status: 404, body: '{"error":"not_found"}' }));
    const client = createZcashMeClient({
      getMixnetIntent: () => "on",
      getMixnetStatus: async () => ({ ready: true, state: "ready" }),
      mixnetHttpGet,
      fetchImpl: jest.fn(),
      now: () => clock,
    });

    const r1 = await client.lookup("nobody");
    expect(r1).toMatchObject({ ok: false, reason: "not-found", transport: "nym", cached: false });

    clock += 1000;
    const r2 = await client.lookup("nobody");
    expect(r2).toMatchObject({ ok: false, reason: "not-found", transport: "nym", cached: true });
    expect(mixnetHttpGet).toHaveBeenCalledTimes(1);

    clock += CACHE_TTL_MS + 1;
    await client.lookup("nobody");
    expect(mixnetHttpGet).toHaveBeenCalledTimes(2);
  });

  test("deduplicates concurrent lookups and supports clearnet when Mixnet Mode is explicitly OFF", async () => {
    let release;
    const gate = new Promise((r) => {
      release = r;
    });
    const fetchImpl = jest.fn().mockImplementation(async () => {
      await gate;
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(SAMPLE_LIVE_PAYLOAD),
      };
    });
    const mixnetHttpGet = jest.fn();
    const client = createZcashMeClient({
      getMixnetIntent: () => "off",
      getMixnetStatus: async () => ({ ready: false, state: "switched_off" }),
      mixnetHttpGet,
      fetchImpl,
      now: () => 5000,
    });

    const p1 = client.lookup("yoshi");
    const p2 = client.lookup("yoshi");
    release();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.ok && r2.ok).toBe(true);
    expect(r1.transport).toBe("clearnet");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(mixnetHttpGet).not.toHaveBeenCalled();
  });

  test("fetchAvatar fails closed in Mixnet Mode and validates allowlist, MIME (no SVG), and size in clearnet Mode", async () => {
    let intent = "on";
    const mixnetHttpGet = jest
      .fn()
      .mockResolvedValue(JSON.stringify({ status: 200, body: JSON.stringify(SAMPLE_LIVE_PAYLOAD) }));
    const fetchImpl = jest.fn();
    const client = createZcashMeClient({
      getMixnetIntent: () => intent,
      getMixnetStatus: async () => ({ ready: intent === "on", state: intent === "on" ? "ready" : "switched_off" }),
      mixnetHttpGet,
      fetchImpl,
    });

    // Seed allowlisted avatar URL via Nym lookup.
    await client.lookup("yoshi");

    // In Mixnet Mode, avatar fetch MUST return null without calling clearnet fetch.
    expect(await client.fetchAvatar("https://cdn.zcash.me/avatars/yoshi.png")).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();

    // Switch to clearnet mode.
    intent = "off";

    // Unlisted URL is refused (SSRF protection).
    expect(await client.fetchAvatar("https://evil.example.com/pixel.png")).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();

    // SVG is refused even if allowlisted (prevents SVG XSS).
    fetchImpl.mockResolvedValueOnce({
      ok: true,
      headers: { get: () => "image/svg+xml" },
      arrayBuffer: async () => Buffer.from("<svg/>"),
    });
    expect(await client.fetchAvatar("https://cdn.zcash.me/avatars/yoshi.png")).toBeNull();

    // Oversized PNG is refused.
    client.clearCache();
    fetchImpl.mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(SAMPLE_LIVE_PAYLOAD),
    });
    await client.lookup("yoshi");
    fetchImpl.mockResolvedValueOnce({
      ok: true,
      headers: { get: () => "image/png" },
      arrayBuffer: async () => Buffer.alloc(AVATAR_MAX_BYTES + 1, 1),
    });
    expect(await client.fetchAvatar("https://cdn.zcash.me/avatars/yoshi.png")).toBeNull();

    // Valid small PNG returns data: URI.
    client.clearCache();
    fetchImpl.mockResolvedValueOnce({
      ok: true,
      status: 200,
      text: async () => JSON.stringify(SAMPLE_LIVE_PAYLOAD),
    });
    await client.lookup("yoshi");
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
    fetchImpl.mockResolvedValueOnce({
      ok: true,
      headers: { get: () => "image/png; charset=binary" },
      arrayBuffer: async () => pngBytes,
    });
    const dataUri = await client.fetchAvatar("https://cdn.zcash.me/avatars/yoshi.png");
    expect(dataUri).toBe(`data:image/png;base64,${pngBytes.toString("base64")}`);
    expect(fetchImpl.mock.calls[fetchImpl.mock.calls.length - 1][1]).toMatchObject({ redirect: "error" });
  });

  test("fetchAvatar rejects oversized content-length up front and stops streaming reader past AVATAR_MAX_BYTES", async () => {
    const fetchImpl = jest.fn();
    const client = createZcashMeClient({
      getMixnetIntent: () => "off",
      getMixnetStatus: async () => ({ ready: false, state: "switched_off" }),
      mixnetHttpGet: jest.fn(),
      fetchImpl,
    });

    // 1) Declared content-length > AVATAR_MAX_BYTES rejects without calling arrayBuffer/body reader.
    const arrayBufferSpy = jest.fn();
    fetchImpl
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(SAMPLE_LIVE_PAYLOAD) })
      .mockResolvedValueOnce({
        ok: true,
        url: "https://cdn.zcash.me/avatars/yoshi.png",
        headers: {
          get: (name) => (name === "content-type" ? "image/png" : name === "content-length" ? String(AVATAR_MAX_BYTES + 10) : null),
        },
        arrayBuffer: arrayBufferSpy,
      });
    await client.lookup("yoshi");
    expect(await client.fetchAvatar("https://cdn.zcash.me/avatars/yoshi.png")).toBeNull();
    expect(arrayBufferSpy).not.toHaveBeenCalled();

    // 2) Streaming body exceeding AVATAR_MAX_BYTES cancels reader immediately.
    client.clearCache();
    let reads = 0;
    const cancelSpy = jest.fn().mockResolvedValue(undefined);
    const reader = {
      read: jest.fn().mockImplementation(async () => {
        reads += 1;
        if (reads <= 3) return { done: false, value: new Uint8Array(128 * 1024) };
        return { done: true, value: undefined };
      }),
      cancel: cancelSpy,
      releaseLock: jest.fn(),
    };
    fetchImpl
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(SAMPLE_LIVE_PAYLOAD) })
      .mockResolvedValueOnce({
        ok: true,
        url: "https://cdn.zcash.me/avatars/yoshi.png",
        headers: { get: (name) => (name === "content-type" ? "image/png" : null) },
        body: { getReader: () => reader },
      });
    await client.lookup("yoshi");
    expect(await client.fetchAvatar("https://cdn.zcash.me/avatars/yoshi.png")).toBeNull();
    expect(reads).toBe(3); // 128 KiB * 3 > 256 KiB triggers cancel without reading further
    expect(cancelSpy).toHaveBeenCalledTimes(1);

    // 3) Rejects final res.url pointing to localhost / HTTP downgrade.
    client.clearCache();
    fetchImpl
      .mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(SAMPLE_LIVE_PAYLOAD) })
      .mockResolvedValueOnce({
        ok: true,
        url: "https://127.0.0.1/internal.png",
        headers: { get: (name) => (name === "content-type" ? "image/png" : null) },
        arrayBuffer: async () => Buffer.from([1, 2, 3]),
      });
    await client.lookup("yoshi");
    expect(await client.fetchAvatar("https://cdn.zcash.me/avatars/yoshi.png")).toBeNull();
  });

  test("caps allowedAvatarUrls to MAX_ALLOWED_AVATARS (evicting oldest entries)", async () => {
    const fetchImpl = jest.fn();
    const client = createZcashMeClient({
      getMixnetIntent: () => "off",
      getMixnetStatus: async () => ({ ready: false, state: "switched_off" }),
      mixnetHttpGet: jest.fn(),
      fetchImpl,
    });

    for (let i = 0; i <= MAX_ALLOWED_AVATARS; i += 1) {
      const payload = {
        ...SAMPLE_LIVE_PAYLOAD,
        username: `user${i}`,
        profile_image_url: `https://cdn.zcash.me/avatars/user${i}.png`,
      };
      fetchImpl.mockResolvedValueOnce({ ok: true, status: 200, text: async () => JSON.stringify(payload) });
      await client.lookup(`user${i}`);
    }

    // Oldest entry (user0) was evicted from allowlist, so fetchAvatar returns null without fetching.
    const callsBefore = fetchImpl.mock.calls.length;
    expect(await client.fetchAvatar("https://cdn.zcash.me/avatars/user0.png")).toBeNull();
    expect(fetchImpl.mock.calls.length).toBe(callsBefore);
  });
});
