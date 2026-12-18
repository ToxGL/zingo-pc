#!/usr/bin/env node

// Reproducible live end-to-end verification of Zingo PC's Nym Mixnet + ZNS +
// Zcash.me integration through the compiled Neon addon (`src/native.node`).
//
// Exercises the exact main-process modules (`public/znsNymTransport.js` and
// `public/zcashMeClient.js`) under SES `lockdown({ overrideTaming: "severe" })`
// using an ephemeral testnet wallet inside `os.tmpdir()` (cleaned up on exit;
// zero secrets, zero persistent state, zero clearnet calls allowed while Mixnet
// Mode is ON).
//
// Usage:
//   node scripts/verify-nym-zns-e2e.js

const fs = require("fs");
const os = require("os");
const path = require("path");

// Mirror public/electron.js SES hardening before loading app modules.
require("ses");
global.lockdown({
  errorTaming: "unsafe",
  consoleTaming: "unsafe",
  errorTrapping: "none",
  unhandledRejectionTrapping: "none",
  overrideTaming: "severe",
  stackFiltering: "verbose",
  evalTaming: "unsafe-eval",
});

const { createZnsTransport } = require("../public/znsNymTransport");
const { createZcashMeClient } = require("../public/zcashMeClient");

const LIGHTWALLETD_URL = process.env.ZINGO_E2E_LIGHTWALLETD || "https://testnet.zec.rocks:443";
const BOOTSTRAP_TIMEOUT_MS = Number(process.env.ZINGO_E2E_BOOTSTRAP_TIMEOUT_MS) || 90_000;
const POLL_INTERVAL_MS = 1000;
const AVAILABILITY_PROBE_NAME = "zingonymverify987654";

function assert(condition, message) {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
}

function loadNative() {
  const nativePath = path.join(__dirname, "..", "src", "native.node");
  if (!fs.existsSync(nativePath)) {
    throw new Error(`Missing ${nativePath}. Build the native bridge first with \`yarn neon\`.`);
  }
  return require(nativePath);
}

async function waitForNymReady(native, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let lastState = null;
  while (Date.now() < deadline) {
    const parsed = JSON.parse(await native.network_status());
    const state = parsed && parsed.nym && parsed.nym.state ? parsed.nym.state : "unattached";
    if (state !== lastState) {
      console.log(`  [nym] state -> ${state}`);
      lastState = state;
    }
    if (state === "ready") return;
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
  throw new Error(`Nym mixnet did not reach "ready" within ${timeoutMs}ms (last state: ${lastState})`);
}

async function main() {
  const startedAt = Date.now();
  const native = loadNative();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "zingo-nym-zns-e2e-"));
  const walletDir = path.join(tmpDir, "wallets");
  const nymDir = path.join(tmpDir, "nym");
  fs.mkdirSync(walletDir, { recursive: true });
  fs.mkdirSync(nymDir, { recursive: true });

  let clearnetCalls = 0;
  const forbiddenFetch = () => {
    clearnetCalls += 1;
    throw new Error("PRIVACY VIOLATION: clearnet fetch() was invoked while Mixnet Mode is ON");
  };

  const getMixnetStatus = async () => {
    const parsed = JSON.parse(await native.network_status());
    const nym = parsed && parsed.nym;
    if (nym && nym.state === "ready") return { ready: true, state: "ready" };
    return { ready: false, state: nym && nym.state ? nym.state : "unattached" };
  };

  const zns = createZnsTransport({
    getMixnetIntent: () => "on",
    getMixnetStatus,
    mixnetHttpPost: (url, contentType, body, timeoutMs) =>
      native.mixnet_http_post(url, contentType, body, timeoutMs),
    fetchImpl: forbiddenFetch,
  });

  const zcashMe = createZcashMeClient({
    getMixnetIntent: () => "on",
    getMixnetStatus,
    mixnetHttpGet: (url, timeoutMs) => native.mixnet_http_get(url, timeoutMs),
    fetchImpl: forbiddenFetch,
  });

  let exitCode = 0;
  let initialized = false;
  try {
    console.log("Zingo PC — Live Nym Mixnet + ZNS + Zcash.me E2E Verification");
    console.log("  SES lockdown active (overrideTaming: severe)");

    // 1. Pre-init fail-closed verification (no wallet open).
    assert(typeof native.mixnet_http_get === "function", "native.mixnet_http_get must be exported");
    assert(typeof native.mixnet_http_post === "function", "native.mixnet_http_post must be exported");
    assert(typeof native.network_status === "function", "native.network_status must be exported");

    const preZns = await zns.resolveName("almatymeetup", "test");
    const preAvail = await zns.checkAvailability("almatymeetup", "test");
    const preZme = await zcashMe.lookup("yoshi");
    assert(!preZns.ok && preZns.reason === "mixnet-not-ready" && preZns.transport === "nym", "pre-init ZNS must fail closed");
    assert(!preAvail.ok && preAvail.reason === "mixnet-not-ready" && preAvail.transport === "nym", "pre-init availability must fail closed");
    assert(!preZme.ok && preZme.reason === "mixnet-not-ready" && preZme.transport === "nym", "pre-init Zcash.me must fail closed");
    assert(clearnetCalls === 0, "zero clearnet calls before init");
    console.log("[PASS] 1/6 Pre-init fail-closed (mixnet-not-ready, 0 clearnet calls)");

    // 2. Initialize ephemeral testnet wallet & wait for in-process Nym client.
    native.set_wallet_base_dir(walletDir);
    native.set_nym_cache_dir(nymDir);
    const initOutput = native.init_new(LIGHTWALLETD_URL, "test", "Medium", 1, "e2e_nym_zns_verify");
    initialized = true;
    assert(typeof initOutput === "string" && !initOutput.startsWith("Error:"), `init_new failed: ${initOutput}`);
    await waitForNymReady(native, BOOTSTRAP_TIMEOUT_MS);
    console.log("[PASS] 2/6 Ephemeral testnet wallet initialized & Nym mixnet ready");

    // 3. Live Nym POST: mainnet ZNS registry verification + testnet availability check.
    const verifiedMain = await zns.verifyRegistry("main");
    assert(
      verifiedMain.ok && verifiedMain.transport === "nym" && verifiedMain.syncedHeight > 0,
      `verifyRegistry("main") failed: ${JSON.stringify(verifiedMain)}`,
    );
    const avail = await zns.checkAvailability(AVAILABILITY_PROBE_NAME, "test");
    assert(
      avail.ok && avail.available === true && avail.transport === "nym" && avail.annualUsd === 18 && avail.foreverUsd === 72,
      `checkAvailability failed: ${JSON.stringify(avail)}`,
    );
    console.log(
      `[PASS] 3/6 Live Nym POST verifyRegistry(main, height=${verifiedMain.syncedHeight}) + checkAvailability(${AVAILABILITY_PROBE_NAME}.zcash -> available, $${avail.annualUsd}/yr)`,
    );

    // 4. Live Nym POST: testnet forward resolve + reverse lookup.
    const resolved = await zns.resolveName("almatymeetup", "test");
    assert(
      resolved.ok &&
        resolved.transport === "nym" &&
        resolved.name === "almatymeetup" &&
        typeof resolved.address === "string" &&
        resolved.address.startsWith("utest1"),
      `resolveName("almatymeetup", "test") failed: ${JSON.stringify(resolved)}`,
    );
    const reversed = await zns.reverseLookup(resolved.address, "test");
    assert(
      reversed.ok &&
        reversed.transport === "nym" &&
        Array.isArray(reversed.names) &&
        reversed.names.some((entry) => entry.name === "almatymeetup"),
      `reverseLookup failed: ${JSON.stringify(reversed)}`,
    );
    console.log(
      `[PASS] 4/6 Live Nym POST resolveName("almatymeetup", "test") -> ${resolved.address.slice(0, 18)}... & reverseLookup -> [${reversed.names.map((e) => e.name).join(", ")}]`,
    );

    // 5. Live Nym GET: Zcash.me lookup + fail-closed avatar guard.
    const profileRes = await zcashMe.lookup("yoshi");
    assert(
      profileRes.ok &&
        profileRes.transport === "nym" &&
        profileRes.profile.username === "yoshi" &&
        profileRes.profile.addressVerified === true,
      `zcashMe.lookup("yoshi") failed: ${JSON.stringify(profileRes)}`,
    );
    for (const link of profileRes.profile.links) {
      assert(link.url.startsWith("https://"), `non-HTTPS social link slipped through: ${link.url}`);
    }
    if (profileRes.profile.profileImageUrl) {
      const avatar = await zcashMe.fetchAvatar(profileRes.profile.profileImageUrl);
      assert(avatar === null, "fetchAvatar must return null fail-closed while Mixnet Mode is ON");
    }
    console.log(
      `[PASS] 5/6 Live Nym GET zcashMe.lookup("yoshi") -> addressVerified=${profileRes.profile.addressVerified}, links=${profileRes.profile.links.length}, avatar=fail-closed`,
    );

    // 6. Post-set_mixnet(false) fail-closed check while intent remains ON.
    await native.set_mixnet(false);
    const postZns = await zns.resolveName("almatymeetup", "test", { fresh: true });
    const postZme = await zcashMe.lookup("yoshi", { fresh: true });
    assert(
      !postZns.ok && postZns.reason === "mixnet-not-ready" && postZns.transport === "nym",
      `post-disable ZNS must fail closed: ${JSON.stringify(postZns)}`,
    );
    assert(
      !postZme.ok && postZme.reason === "mixnet-not-ready" && postZme.transport === "nym",
      `post-disable Zcash.me must fail closed: ${JSON.stringify(postZme)}`,
    );
    assert(clearnetCalls === 0, `expected 0 clearnet calls, observed ${clearnetCalls}`);
    console.log("[PASS] 6/6 Post-set_mixnet(false) fail-closed (mixnet-not-ready, 0 clearnet calls)");

    const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(1);
    console.log(`\nALL 6 LIVE NYM MIXNET E2E CHECKS PASSED in ${elapsedSec}s (0 clearnet calls).`);
  } catch (err) {
    exitCode = 1;
    console.error(`\n[FAIL] ${err && err.stack ? err.stack : err}`);
  } finally {
    if (initialized) {
      try {
        native.deinitialize();
      } catch {
        // Ignore teardown errors during cleanup.
      }
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup errors.
    }
    process.exit(exitCode);
  }
}

main();
