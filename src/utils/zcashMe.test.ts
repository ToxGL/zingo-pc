import {
  _clearZcashMeCacheForTests,
  evaluateRecipientVerification,
  extractSlashHandle,
  extractZcashMeUsername,
  fetchZcashMeAvatar,
  getCachedZcashMeLookup,
  isSafeAvatarDataUri,
  isSafeHttpsUrl,
  isSlashHandle,
  lookupZcashMeProfile,
  sanitizeZcashMeLinks,
  zcashMeProfileUrl,
  type ZcashMeLookupResult,
  type ZcashMeProfile,
} from "./zcashMe";

jest.mock("../electronBridge");

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ipcRenderer } = require("../electronBridge");

const makeProfile = (overrides: Partial<ZcashMeProfile> = {}): ZcashMeProfile => ({
  username: "yoshi",
  displayName: "Yoshi",
  address: "u1yoshiverifiedaddress0000000000000000000000000000000",
  addressVerified: true,
  znsActive: true,
  lastVerifiedAt: "2026-01-15T12:00:00Z",
  bio: "Zcash builder",
  location: "Cyberspace",
  profileImageUrl: "https://cdn.zcash.me/avatars/yoshi.png",
  links: [
    { platform: "x", label: "@yoshi", url: "https://x.com/yoshi" },
    { platform: "github", label: "yoshi", url: "https://github.com/yoshi" },
  ],
  ...overrides,
});

beforeEach(() => {
  _clearZcashMeCacheForTests();
  (ipcRenderer.invoke as jest.Mock).mockReset();
});

describe("handle & username parsing", () => {
  it("recognizes slash handles and extracts normalized usernames", () => {
    expect(isSlashHandle("/alice")).toBe(true);
    expect(isSlashHandle("  /Yoshi_42 ")).toBe(true);
    expect(isSlashHandle("/bob-zec")).toBe(true);
    expect(isSlashHandle("/")).toBe(false);
    expect(isSlashHandle("/a/b")).toBe(false);
    expect(isSlashHandle("alice.zcash")).toBe(false);

    expect(extractSlashHandle("/Alice")).toBe("alice");
    expect(extractSlashHandle("alice")).toBeNull();
  });

  it("extracts usernames from ZNS aliases, slash handles, @handles, and bare names", () => {
    expect(extractZcashMeUsername("alice.zcash")).toBe("alice");
    expect(extractZcashMeUsername("Alice.ZEC")).toBe("alice");
    expect(extractZcashMeUsername("/yoshi")).toBe("yoshi");
    expect(extractZcashMeUsername("@yoshi_1")).toBe("yoshi_1");
    expect(extractZcashMeUsername("bob")).toBe("bob");
  });

  it("rejects Zcash addresses, URIs, and invalid characters", () => {
    expect(extractZcashMeUsername("u1abcdefghijklmnop")).toBeNull();
    expect(extractZcashMeUsername("utest1abc")).toBeNull();
    expect(extractZcashMeUsername("t1abc123")).toBeNull();
    expect(extractZcashMeUsername("zcash:u1abc")).toBeNull();
    expect(extractZcashMeUsername("../etc/passwd")).toBeNull();
    expect(extractZcashMeUsername("alice?foo=bar")).toBeNull();
    expect(extractZcashMeUsername("alice.com")).toBeNull();
    expect(extractZcashMeUsername("")).toBeNull();
  });

  it("builds canonical HTTPS profile URLs", () => {
    expect(zcashMeProfileUrl("alice.zcash")).toBe("https://zcash.me/alice");
    expect(zcashMeProfileUrl("/Yoshi")).toBe("https://zcash.me/yoshi");
    expect(zcashMeProfileUrl("../bad")).toBeNull();
  });
});

describe("URL, avatar, and link sanitization", () => {
  it("accepts strictly valid HTTPS URLs and rejects unsafe schemes, creds, and control chars", () => {
    expect(isSafeHttpsUrl("https://github.com/yoshi")).toBe(true);
    expect(isSafeHttpsUrl("https://x.com/yoshi?lang=en")).toBe(true);

    expect(isSafeHttpsUrl("http://github.com/yoshi")).toBe(false);
    expect(isSafeHttpsUrl(["javascript", "alert(1)"].join(":"))).toBe(false);
    expect(isSafeHttpsUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeHttpsUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeHttpsUrl("https://user:pass@evil.example/path")).toBe(false);
    expect(isSafeHttpsUrl("https://user@evil.example/path")).toBe(false);
    expect(isSafeHttpsUrl("https://example.com/\r\nX-Inject: 1")).toBe(false);
    expect(isSafeHttpsUrl(null)).toBe(false);
    expect(isSafeHttpsUrl("")).toBe(false);
  });

  it("allows only base64 raster data URIs for avatars (never SVG or external URLs)", () => {
    expect(isSafeAvatarDataUri("data:image/png;base64,iVBORw0KGgo=")).toBe(true);
    expect(isSafeAvatarDataUri("data:image/jpeg;base64,/9j/4AAQ")).toBe(true);
    expect(isSafeAvatarDataUri("data:image/webp;base64,UklGRg==")).toBe(true);
    expect(isSafeAvatarDataUri("data:image/gif;base64,R0lGODlh")).toBe(true);

    expect(isSafeAvatarDataUri("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBe(false);
    expect(isSafeAvatarDataUri("https://cdn.zcash.me/avatar.png")).toBe(false);
    expect(isSafeAvatarDataUri(["javascript", "alert(1)"].join(":"))).toBe(false);
  });

  it("sanitizes social links, stripping unsafe URLs and duplicates", () => {
    const clean = sanitizeZcashMeLinks([
      { platform: "x", label: "@yoshi", url: "https://x.com/yoshi" },
      { platform: "x", label: "dup", url: "https://x.com/yoshi" },
      { platform: "xss", label: "Click", url: ["javascript", "alert(1)"].join(":") },
      { platform: "http", label: "Plain", url: "http://example.com" },
      { platform: "creds", label: "Creds", url: "https://a:b@example.com" },
      { platform: "", label: "", url: "https://www.electriccoin.co/" },
    ]);
    expect(clean).toEqual([
      { platform: "x", label: "@yoshi", url: "https://x.com/yoshi" },
      { platform: "electriccoin.co", label: "electriccoin.co", url: "https://www.electriccoin.co/" },
    ]);
  });
});

describe("lookupZcashMeProfile", () => {
  it("invokes zcashme:lookup IPC with normalized username and caches the result", async () => {
    const profile = makeProfile();
    (ipcRenderer.invoke as jest.Mock).mockResolvedValue({
      ok: true,
      profile,
      transport: "nym",
      fetchedAt: 1700000000000,
    });

    const first = await lookupZcashMeProfile("yoshi.zcash");
    expect(first.ok).toBe(true);
    expect(ipcRenderer.invoke).toHaveBeenCalledTimes(1);
    expect(ipcRenderer.invoke).toHaveBeenCalledWith("zcashme:lookup", "yoshi", undefined);

    // Slash handle hits the same cache key without another IPC call.
    const second = await lookupZcashMeProfile("/yoshi");
    expect(second).toEqual(first);
    expect(ipcRenderer.invoke).toHaveBeenCalledTimes(1);
    expect(getCachedZcashMeLookup("yoshi.zec")).toEqual(first);
  });

  it("bypasses cache when fresh: true is requested", async () => {
    (ipcRenderer.invoke as jest.Mock).mockResolvedValue({
      ok: true,
      profile: makeProfile(),
      transport: "nym",
      fetchedAt: Date.now(),
    });
    await lookupZcashMeProfile("yoshi.zcash");
    await lookupZcashMeProfile("yoshi.zcash", { fresh: true });
    expect(ipcRenderer.invoke).toHaveBeenCalledTimes(2);
    expect(ipcRenderer.invoke).toHaveBeenLastCalledWith("zcashme:lookup", "yoshi", { fresh: true });
  });

  it("deduplicates concurrent in-flight lookups for the same username", async () => {
    let resolveIpc: (v: unknown) => void = () => {};
    (ipcRenderer.invoke as jest.Mock).mockImplementation(
      () => new Promise((res) => (resolveIpc = res)),
    );

    const p1 = lookupZcashMeProfile("yoshi.zcash");
    const p2 = lookupZcashMeProfile("/yoshi");
    expect(ipcRenderer.invoke).toHaveBeenCalledTimes(1);

    resolveIpc({ ok: true, profile: makeProfile(), transport: "nym", fetchedAt: Date.now() });
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual(r2);
  });

  it("strips unsafe links & avatar URLs returned by IPC as defense-in-depth", async () => {
    (ipcRenderer.invoke as jest.Mock).mockResolvedValue({
      ok: true,
      profile: makeProfile({
        profileImageUrl: ["javascript", "alert(1)"].join(":"),
        links: [
          { platform: "github", label: "gh", url: "https://github.com/yoshi" },
          { platform: "evil", label: "bad", url: ["javascript", "void(0)"].join(":") },
        ],
      }),
      transport: "clearnet",
      fetchedAt: Date.now(),
    });

    const res = await lookupZcashMeProfile("/yoshi");
    expect(res).toMatchObject({
      ok: true,
      transport: "clearnet",
      profile: {
        profileImageUrl: null,
        links: [{ platform: "github", label: "gh", url: "https://github.com/yoshi" }],
      },
    });
  });

  it("caches not-found responses but does NOT cache mixnet-not-ready or network errors", async () => {
    (ipcRenderer.invoke as jest.Mock).mockResolvedValueOnce({
      ok: false,
      reason: "not-found",
      transport: "nym",
    });
    const nf1 = await lookupZcashMeProfile("nobody.zcash");
    const nf2 = await lookupZcashMeProfile("nobody.zcash");
    expect(nf1).toEqual({ ok: false, reason: "not-found", transport: "nym" });
    expect(nf2).toEqual(nf1);
    expect(ipcRenderer.invoke).toHaveBeenCalledTimes(1);

    (ipcRenderer.invoke as jest.Mock)
      .mockResolvedValueOnce({ ok: false, reason: "mixnet-not-ready", transport: "nym" })
      .mockResolvedValueOnce({ ok: true, profile: makeProfile({ username: "alice" }), transport: "nym", fetchedAt: 1 });

    const waitRes = await lookupZcashMeProfile("alice.zcash");
    expect(waitRes).toEqual({ ok: false, reason: "mixnet-not-ready", transport: "nym" });

    const retryRes = await lookupZcashMeProfile("alice.zcash");
    expect(retryRes.ok).toBe(true);
    expect(ipcRenderer.invoke).toHaveBeenCalledTimes(3);
  });

  it("returns invalid-username without calling IPC for addresses or invalid handles", async () => {
    const res = await lookupZcashMeProfile("u1notaname");
    expect(res).toEqual({ ok: false, reason: "invalid-username", transport: "nym" });
    expect(ipcRenderer.invoke).not.toHaveBeenCalled();
  });

  it("handles IPC rejection gracefully without throwing", async () => {
    (ipcRenderer.invoke as jest.Mock).mockRejectedValue(new Error("ipc closed"));
    const res = await lookupZcashMeProfile("yoshi.zcash");
    expect(res).toEqual({ ok: false, reason: "network", transport: "nym", detail: "ipc closed" });
  });
});

describe("fetchZcashMeAvatar", () => {
  it("returns validated raster data URI from main proxy and caches it", async () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    (ipcRenderer.invoke as jest.Mock).mockResolvedValue(png);

    const a1 = await fetchZcashMeAvatar("https://cdn.zcash.me/avatars/yoshi.png");
    const a2 = await fetchZcashMeAvatar("https://cdn.zcash.me/avatars/yoshi.png");
    expect(a1).toBe(png);
    expect(a2).toBe(png);
    expect(ipcRenderer.invoke).toHaveBeenCalledTimes(1);
    expect(ipcRenderer.invoke).toHaveBeenCalledWith("zcashme:avatar", "https://cdn.zcash.me/avatars/yoshi.png");
  });

  it("rejects non-HTTPS avatar URLs without calling IPC and rejects SVG data URIs from IPC", async () => {
    expect(await fetchZcashMeAvatar("http://insecure.example/a.png")).toBeNull();
    expect(ipcRenderer.invoke).not.toHaveBeenCalled();

    (ipcRenderer.invoke as jest.Mock).mockResolvedValue("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=");
    expect(await fetchZcashMeAvatar("https://cdn.zcash.me/a.svg")).toBeNull();
  });

  it("returns null cleanly when main proxy fails closed under Nym mixnet", async () => {
    (ipcRenderer.invoke as jest.Mock).mockResolvedValue(null);
    expect(await fetchZcashMeAvatar("https://cdn.zcash.me/a.png")).toBeNull();
  });
});

describe("evaluateRecipientVerification", () => {
  const addrA = "u1addressaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const addrB = "u1addressbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";

  it("returns verified-match when profile is verified and matches ZNS address", () => {
    const lookup: ZcashMeLookupResult = {
      ok: true,
      profile: makeProfile({ address: addrA, addressVerified: true }),
      transport: "nym",
      fetchedAt: 1,
    };
    const verdict = evaluateRecipientVerification(lookup, addrA);
    expect(verdict).toMatchObject({
      status: "verified-match",
      znsMatched: true,
      transport: "nym",
    });
  });

  it("returns verified-match (znsMatched=false) for slash-handle profile with no ZNS address", () => {
    const lookup: ZcashMeLookupResult = {
      ok: true,
      profile: makeProfile({ address: addrA, addressVerified: true }),
      transport: "clearnet",
      fetchedAt: 1,
    };
    const verdict = evaluateRecipientVerification(lookup, null);
    expect(verdict).toMatchObject({
      status: "verified-match",
      znsMatched: false,
    });
  });

  it("returns address-mismatch whenever ZNS address differs from Zcash.me address (even if unverified)", () => {
    const lookupVerified: ZcashMeLookupResult = {
      ok: true,
      profile: makeProfile({ address: addrB, addressVerified: true }),
      transport: "nym",
      fetchedAt: 1,
    };
    expect(evaluateRecipientVerification(lookupVerified, addrA)).toEqual({
      status: "address-mismatch",
      profile: lookupVerified.profile,
      transport: "nym",
      znsAddress: addrA,
      profileAddress: addrB,
    });

    const lookupUnverified: ZcashMeLookupResult = {
      ok: true,
      profile: makeProfile({ address: addrB, addressVerified: false }),
      transport: "nym",
      fetchedAt: 1,
    };
    expect(evaluateRecipientVerification(lookupUnverified, addrA).status).toBe("address-mismatch");
  });

  it("returns unverified-profile when addressVerified is false or profile has no address", () => {
    const unverified: ZcashMeLookupResult = {
      ok: true,
      profile: makeProfile({ address: addrA, addressVerified: false }),
      transport: "nym",
      fetchedAt: 1,
    };
    const v1 = evaluateRecipientVerification(unverified, addrA);
    expect(v1).toMatchObject({
      status: "unverified-profile",
      znsMatched: true,
    });

    const noAddr: ZcashMeLookupResult = {
      ok: true,
      profile: makeProfile({ address: null, addressVerified: true }),
      transport: "nym",
      fetchedAt: 1,
    };
    expect(evaluateRecipientVerification(noAddr, addrA).status).toBe("unverified-profile");
  });

  it("maps not-found, mixnet-not-ready, and error lookup failures cleanly", () => {
    expect(evaluateRecipientVerification({ ok: false, reason: "not-found", transport: "nym" }, addrA)).toEqual({
      status: "not-found",
      transport: "nym",
    });
    expect(
      evaluateRecipientVerification(
        { ok: false, reason: "mixnet-not-ready", transport: "nym", detail: "bootstrapping" },
        addrA,
      ),
    ).toEqual({
      status: "mixnet-wait",
      transport: "nym",
      detail: "bootstrapping",
    });
    expect(
      evaluateRecipientVerification({ ok: false, reason: "mixnet-error", transport: "nym", detail: "timeout" }, addrA),
    ).toEqual({
      status: "error",
      transport: "nym",
      reason: "mixnet-error",
      detail: "timeout",
    });
  });
});