// Main-process ZNS Name-Holder Petitions store, deterministic SHA-256 ID,
// Nym ownership verification, strict duplicate prevention, and import/verify tests.
/* eslint-disable @typescript-eslint/no-require-imports */
const fs = require("fs");
const os = require("os");
const path = require("path");
const { bech32m } = require("bech32");
const {
  computePetitionId,
  buildPetitionSignMemo,
  createZnsPetitionsStore,
} = require("../../public/znsPetitionsStore");

function makeSyntheticUa(prefix, fillByte) {
  return bech32m.encode(prefix, bech32m.toWords(Buffer.alloc(61, fillByte)), 1000);
}

const PETITION_UA = makeSyntheticUa("u", 0x01);
const ALICE_UA = makeSyntheticUa("u", 0x11);
const BOB_UA = makeSyntheticUa("u", 0x22);
const ATTACKER_UA = makeSyntheticUa("u", 0x99);
const TEST_UA = makeSyntheticUa("utest", 0x55);
const VALID_TXID_1 = "a".repeat(64);
const VALID_TXID_2 = "b".repeat(64);

function makeTempStoreFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zingo-zns-petitions-"));
  return { dir, filePath: path.join(dir, "zns-petitions.json") };
}

describe("znsPetitionsStore — canonical ID & memo", () => {
  test("computes deterministic 16-hex SHA-256 petitionId and canonical memo", () => {
    const id1 = computePetitionId({
      title: "Support Shielded By Default",
      statement: "We support shielded-first Zcash wallets.",
      petitionAddress: PETITION_UA,
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    const id2 = computePetitionId({
      title: "Support Shielded By Default",
      statement: "We support shielded-first Zcash wallets.",
      petitionAddress: PETITION_UA,
      createdAt: "2026-01-01T00:00:00.000Z",
    });
    expect(id1).toMatch(/^[0-9a-f]{16}$/);
    expect(id1).toBe(id2);
    expect(buildPetitionSignMemo(id1, "Alice.ZCASH")).toBe(`ZNS:petition:sign:${id1}:alice`);
    expect(buildPetitionSignMemo("not-hex", "alice")).toBeNull();
  });
});

describe("znsPetitionsStore — creation, ownership verification, deduplication & persistence", () => {
  let tmp;

  beforeEach(() => {
    tmp = makeTempStoreFile();
  });

  afterEach(() => {
    fs.rmSync(tmp.dir, { recursive: true, force: true });
  });

  test("creates petitions atomically, persists across reloads, and filters by chain", async () => {
    const store = createZnsPetitionsStore({
      filePath: tmp.filePath,
      resolveZns: jest.fn(),
      now: () => "2026-06-01T12:00:00.000Z",
    });

    const createdMain = await store.create({
      title: "Fund Nym Mixnet",
      statement: "Prioritize mixnet privacy in Zcash wallets.",
      creatorZnsName: "Alice.zcash",
      petitionAddress: PETITION_UA,
      chain: "main",
    });
    expect(createdMain.ok).toBe(true);
    expect(createdMain.petition.creatorZnsName).toBe("alice");
    expect(createdMain.petition.petitionId).toBe(
      computePetitionId({
        title: "Fund Nym Mixnet",
        statement: "Prioritize mixnet privacy in Zcash wallets.",
        petitionAddress: PETITION_UA,
        createdAt: "2026-06-01T12:00:00.000Z",
      }),
    );

    const createdTest = await store.create({
      title: "Testnet Upgrade",
      statement: "Testnet governance check.",
      creatorZnsName: "bob.zec",
      petitionAddress: TEST_UA,
      chain: "test",
      createdAt: "2026-06-02T12:00:00.000Z",
    });
    expect(createdTest.ok).toBe(true);

    // Reload from a brand new store instance pointed at the same file.
    const reloaded = createZnsPetitionsStore({ filePath: tmp.filePath, resolveZns: jest.fn() });
    const all = await reloaded.list();
    expect(all.ok).toBe(true);
    expect(all.petitions).toHaveLength(2);
    expect(all.petitions[0].petitionId).toBe(createdTest.petition.petitionId);

    const mainOnly = await reloaded.list({ chain: "main" });
    expect(mainOnly.petitions).toHaveLength(1);
    expect(mainOnly.petitions[0].chain).toBe("main");

    // Duplicate petition with identical fields & timestamp is rejected.
    const dup = await reloaded.create({
      title: "Fund Nym Mixnet",
      statement: "Prioritize mixnet privacy in Zcash wallets.",
      creatorZnsName: "alice",
      petitionAddress: PETITION_UA,
      chain: "main",
      createdAt: "2026-06-01T12:00:00.000Z",
    });
    expect(dup).toMatchObject({ ok: false, reason: "duplicate-petition" });
  });

  test("verifies ZNS ownership via Nym and strictly prevents duplicate signatures across alias variants", async () => {
    const resolveZns = jest.fn().mockImplementation(async (name) => {
      if (name === "alice") return { ok: true, address: ALICE_UA, name: "alice", transport: "nym" };
      if (name === "bob") return { ok: true, address: BOB_UA, name: "bob", transport: "nym" };
      return { ok: false, reason: "not-found", transport: "nym" };
    });

    const store = createZnsPetitionsStore({
      filePath: tmp.filePath,
      resolveZns,
      now: () => "2026-06-01T12:00:00.000Z",
    });

    const { petition } = await store.create({
      title: "Open ZNS Petition",
      statement: "One ZNS name, one verifiable voice.",
      creatorZnsName: "alice",
      petitionAddress: PETITION_UA,
      chain: "main",
    });

    const expectedMemo = buildPetitionSignMemo(petition.petitionId, "alice");

    // Ownership mismatch rejected.
    const mismatch = await store.recordSignature({
      petitionId: petition.petitionId,
      znsName: "alice",
      address: ATTACKER_UA,
      txid: VALID_TXID_1,
      memo: expectedMemo,
    });
    expect(mismatch).toMatchObject({ ok: false, reason: "ownership-mismatch", transport: "nym" });

    // Unregistered ZNS name rejected.
    const notFound = await store.recordSignature({
      petitionId: petition.petitionId,
      znsName: "ghost",
      txid: VALID_TXID_1,
    });
    expect(notFound).toMatchObject({ ok: false, reason: "zns-not-found", transport: "nym" });

    // Bad memo rejected.
    const badMemo = await store.recordSignature({
      petitionId: petition.petitionId,
      znsName: "alice",
      memo: "ZNS:petition:sign:wrong:alice",
    });
    expect(badMemo).toMatchObject({ ok: false, reason: "invalid-memo" });

    // Bad txid rejected.
    const badTxid = await store.recordSignature({
      petitionId: petition.petitionId,
      znsName: "alice",
      txid: "not-a-valid-64-hex-txid",
    });
    expect(badTxid).toMatchObject({ ok: false, reason: "invalid-txid" });

    // Valid signature succeeds.
    const sig1 = await store.recordSignature({
      petitionId: petition.petitionId,
      znsName: "Alice.zcash",
      address: ALICE_UA,
      txid: VALID_TXID_1,
      memo: expectedMemo,
    });
    expect(sig1.ok).toBe(true);
    expect(sig1.transport).toBe("nym");
    expect(sig1.signature).toMatchObject({
      znsName: "alice",
      address: ALICE_UA,
      memo: expectedMemo,
      txid: VALID_TXID_1,
      status: "verified",
    });
    expect(resolveZns).toHaveBeenCalledWith("alice", "main", { fresh: true });

    // Duplicate attempts under different casing / suffix variants MUST fail.
    for (const variant of ["alice", "ALICE.ZEC", "alice.zcash"]) {
      const dup = await store.recordSignature({
        petitionId: petition.petitionId,
        znsName: variant,
        address: ALICE_UA,
        txid: VALID_TXID_2,
      });
      expect(dup).toMatchObject({ ok: false, reason: "duplicate-signature" });
    }

    // Pending signature can later attach a confirmed txid when attachTxid=true.
    const pending = await store.recordSignature({
      petitionId: petition.petitionId,
      znsName: "bob",
      address: BOB_UA,
      txid: null,
    });
    expect(pending.ok).toBe(true);
    expect(pending.signature.status).toBe("pending-tx");

    const attached = await store.recordSignature({
      petitionId: petition.petitionId,
      znsName: "bob.zec",
      address: BOB_UA,
      txid: VALID_TXID_2,
      attachTxid: true,
    });
    expect(attached.ok).toBe(true);
    expect(attached.signature.txid).toBe(VALID_TXID_2);
    expect(attached.signature.status).toBe("verified");
  });

  test("re-verifies signatures over Nym, detecting ownership transfers, revocations, memo mismatches & mixnet-not-ready", async () => {
    const owners = {
      alice: { ok: true, address: ALICE_UA, name: "alice", transport: "nym" },
      bob: { ok: true, address: BOB_UA, name: "bob", transport: "nym" },
    };
    const resolveZns = jest.fn().mockImplementation(async (name) => {
      return owners[name] || { ok: false, reason: "not-found", transport: "nym" };
    });

    const store = createZnsPetitionsStore({
      filePath: tmp.filePath,
      resolveZns,
      now: () => "2026-06-01T12:00:00.000Z",
    });

    const { petition } = await store.create({
      title: "Re-verify Test",
      statement: "Detect stale or revoked ZNS names.",
      creatorZnsName: "alice",
      petitionAddress: PETITION_UA,
      chain: "main",
    });

    await store.recordSignature({
      petitionId: petition.petitionId,
      znsName: "alice",
      txid: VALID_TXID_1,
    });
    await store.recordSignature({
      petitionId: petition.petitionId,
      znsName: "bob",
      txid: VALID_TXID_2,
    });

    // Now Alice transfers her name to another UA, and Bob releases his name.
    owners.alice = { ok: true, address: ATTACKER_UA, name: "alice", transport: "nym" };
    owners.bob = { ok: false, reason: "not-found", transport: "nym" };

    const check = await store.verify({ petitionId: petition.petitionId });
    expect(check.ok).toBe(true);
    expect(check.petitionIdValid).toBe(true);
    expect(check.verifiedCount).toBe(0);
    expect(check.invalidCount).toBe(2);
    expect(check.results.find((r) => r.znsName === "alice").status).toBe("mismatch");
    expect(check.results.find((r) => r.znsName === "bob").status).toBe("revoked");

    // Restore Alice, but pass a mismatched on-chain tx memo -> mismatch!
    owners.alice = { ok: true, address: ALICE_UA, name: "alice", transport: "nym" };
    const memoCheck = await store.verify({
      petitionId: petition.petitionId,
      txMemos: { [VALID_TXID_1]: "tampered memo" },
    });
    expect(memoCheck.ok).toBe(true);
    const aliceRow = memoCheck.results.find((r) => r.znsName === "alice");
    expect(aliceRow.txMemoMatched).toBe(false);
    expect(aliceRow.status).toBe("mismatch");

    // When Nym is not ready, verify fails closed.
    resolveZns.mockResolvedValueOnce({ ok: false, reason: "mixnet-not-ready", transport: "nym", detail: "starting" });
    const blocked = await store.verify({ petitionId: petition.petitionId });
    expect(blocked).toMatchObject({ ok: false, reason: "mixnet-not-ready", transport: "nym" });
  });

  test("verify forces all signatures to mismatch when petition contents on disk were tampered with", async () => {
    const resolveZns = jest.fn().mockResolvedValue({ ok: true, address: ALICE_UA, name: "alice", transport: "nym" });
    const store = createZnsPetitionsStore({
      filePath: tmp.filePath,
      resolveZns,
      now: () => "2026-06-01T12:00:00.000Z",
    });

    const { petition } = await store.create({
      title: "Original Title",
      statement: "Original statement.",
      creatorZnsName: "alice",
      petitionAddress: PETITION_UA,
      chain: "main",
    });
    await store.recordSignature({
      petitionId: petition.petitionId,
      znsName: "alice",
      txid: VALID_TXID_1,
    });

    // Tamper with the statement directly on disk without changing petitionId.
    const onDisk = JSON.parse(fs.readFileSync(tmp.filePath, "utf8"));
    onDisk.petitions[0].statement = "Tampered statement!";
    fs.writeFileSync(tmp.filePath, JSON.stringify(onDisk, null, 2), "utf8");

    resolveZns.mockClear();
    const check = await store.verify({ petitionId: petition.petitionId });
    expect(check.ok).toBe(true);
    expect(check.petitionIdValid).toBe(false);
    expect(check.verifiedCount).toBe(0);
    expect(check.pendingCount).toBe(0);
    expect(check.invalidCount).toBe(1);
    expect(check.results[0].status).toBe("mismatch");
    expect(check.petition.signatures[0].status).toBe("mismatch");
    // Local integrity check caught tampering without needing to query Nym.
    expect(resolveZns).not.toHaveBeenCalled();
  });

  test("cleans up temporary file if atomic rename fails during save", async () => {
    const failingFs = {
      promises: {
        readFile: fs.promises.readFile,
        mkdir: fs.promises.mkdir,
        writeFile: fs.promises.writeFile,
        unlink: jest.fn((p) => fs.promises.unlink(p)),
        rename: jest.fn().mockRejectedValue(new Error("ENOSPC")),
      },
    };
    const store = createZnsPetitionsStore({
      filePath: tmp.filePath,
      resolveZns: jest.fn(),
      fsImpl: failingFs,
      now: () => "2026-06-01T12:00:00.000Z",
    });

    const res = await store.create({
      title: "Disk Full Test",
      statement: "Ensure temp files are cleaned up on failure.",
      creatorZnsName: "alice",
      petitionAddress: PETITION_UA,
      chain: "main",
    });
    expect(res).toMatchObject({ ok: false, reason: "storage-error" });
    expect(failingFs.promises.unlink).toHaveBeenCalledTimes(1);
    expect(fs.readdirSync(tmp.dir)).toEqual([]);
  });

  test("imports valid exported petitions while rejecting tampered petitionId and deduplicating signatures", async () => {
    const store = createZnsPetitionsStore({
      filePath: tmp.filePath,
      resolveZns: jest.fn(),
      now: () => "2026-06-01T12:00:00.000Z",
    });

    const createdAt = "2026-05-01T00:00:00.000Z";
    const petitionId = computePetitionId({
      title: "Imported Petition",
      statement: "Verifiable across wallets.",
      petitionAddress: PETITION_UA,
      createdAt,
    });
    const aliceMemo = buildPetitionSignMemo(petitionId, "alice");

    // Tampered petitionId rejected.
    const tampered = await store.importPetition({
      petition: {
        petitionId: "0000000000000000",
        title: "Imported Petition",
        statement: "Verifiable across wallets.",
        creatorZnsName: "alice",
        petitionAddress: PETITION_UA,
        chain: "main",
        createdAt,
        signatures: [],
      },
    });
    expect(tampered).toMatchObject({ ok: false, reason: "invalid-petition-id" });

    // Valid import deduplicates Alice variants, drops bad memos, marks unverified until Nym re-check.
    const imported = await store.importPetition({
      petition: {
        petitionId,
        title: "Imported Petition",
        statement: "Verifiable across wallets.",
        creatorZnsName: "Alice.zcash",
        petitionAddress: PETITION_UA,
        chain: "main",
        createdAt,
        signatures: [
          { znsName: "Alice.zcash", address: ALICE_UA, memo: aliceMemo, txid: VALID_TXID_1, signedAt: createdAt },
          { znsName: "ALICE.ZEC", address: ALICE_UA, memo: aliceMemo, txid: VALID_TXID_2, signedAt: createdAt },
          { znsName: "bob", address: BOB_UA, memo: "wrong memo", txid: VALID_TXID_2, signedAt: createdAt },
        ],
      },
    });
    expect(imported.ok).toBe(true);
    expect(imported.importedSignatures).toBe(1);
    expect(imported.petition.signatures).toHaveLength(1);
    expect(imported.petition.signatures[0]).toMatchObject({
      znsName: "alice",
      status: "unverified",
      txid: VALID_TXID_1,
    });
  });
});
