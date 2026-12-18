// ZNS Name-Holder Petitions persistent JSON store & verifier (main process).
//
// Trust & verification model (honest Zcash architecture):
//   - Zcash does not yet provide native arbitrary UA message signing.
//   - Instead, each petition has a deterministic `petitionId` (first 16 hex
//     chars of SHA-256 of `title\nstatement\npetitionAddress\ncreatedAt`) and
//     a canonical shielded signature memo:
//       `ZNS:petition:sign:<petitionId>:<normalizedZnsName>`
//   - Recording or re-verifying a signature resolves `<normalizedZnsName>`
//     through the Nym-routed ZNS transport (`resolveZns`, fail-closed when
//     Mixnet Mode is ON) to confirm current ZNS registry binding, enforces
//     strict per-normalized-name deduplication (`Alice.ZEC`, `alice.zcash`,
//     `alice` all map to `alice`), and validates optional on-chain txid /
//     memo commitments.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { normalizeZnsName, isPlausibleUnifiedAddressForChain } = require("./znsNymTransport");

const STORE_VERSION = 1;
const MAX_TITLE_LENGTH = 160;
const MAX_STATEMENT_LENGTH = 2000;
const PETITION_ID_HEX_LENGTH = 16;
const TXID_RE = /^[0-9a-f]{64}$/i;
const PETITION_ID_RE = /^[0-9a-f]{16}$/;

function normalizeChain(chain) {
  if (chain === "main" || chain === "mainnet") return "main";
  if (chain === "test" || chain === "testnet") return "test";
  return null;
}

/**
 * Computes the deterministic 16-hex-character petition identifier from the
 * immutable petition payload.
 */
function computePetitionId({ title, statement, petitionAddress, createdAt }) {
  const preimage = `${title}\n${statement}\n${petitionAddress}\n${createdAt}`;
  return crypto.createHash("sha256").update(preimage, "utf8").digest("hex").slice(0, PETITION_ID_HEX_LENGTH);
}

/**
 * Builds the canonical shielded memo string for a ZNS petition signature.
 */
function buildPetitionSignMemo(petitionId, rawZnsName) {
  const normalized = normalizeZnsName(rawZnsName);
  if (!normalized || typeof petitionId !== "string" || !PETITION_ID_RE.test(petitionId)) {
    return null;
  }
  return `ZNS:petition:sign:${petitionId}:${normalized}`;
}

function cleanMemo(raw) {
  if (typeof raw !== "string") return "";
  return raw.replace(/\0+$/, "").trim();
}

function clonePetition(petition) {
  return {
    ...petition,
    signatures: petition.signatures.map((sig) => ({ ...sig })),
  };
}

function errorMessage(err) {
  return err && typeof err.message === "string" ? err.message : String(err || "unknown error");
}

function createZnsPetitionsStore({
  filePath,
  resolveZns,
  getTransport = () => "nym",
  now = () => new Date().toISOString(),
  fsImpl = fs,
}) {
  // Serialize disk writes so concurrent IPC requests never race or corrupt JSON.
  let writeChain = Promise.resolve();

  function enqueue(task) {
    const next = writeChain.then(task, task);
    writeChain = next.catch(() => {});
    return next;
  }

  async function loadAll() {
    let raw;
    try {
      raw = await fsImpl.promises.readFile(filePath, "utf8");
    } catch (err) {
      if (err && err.code === "ENOENT") return [];
      throw err;
    }
    if (!raw || !raw.trim()) return [];
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed && parsed.petitions) ? parsed.petitions : [];
    return list.filter((p) => p && typeof p.petitionId === "string" && Array.isArray(p.signatures));
  }

  async function saveAll(petitions) {
    const dir = path.dirname(filePath);
    await fsImpl.promises.mkdir(dir, { recursive: true });
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    const payload = JSON.stringify({ version: STORE_VERSION, petitions }, null, 2);
    try {
      await fsImpl.promises.writeFile(tmpPath, payload, "utf8");
      await fsImpl.promises.rename(tmpPath, filePath);
    } catch (err) {
      await fsImpl.promises.unlink(tmpPath).catch(() => {});
      throw err;
    }
  }

  async function list(opts = {}) {
    try {
      const petitions = await loadAll();
      const filterChain = opts && opts.chain ? normalizeChain(opts.chain) : null;
      const filtered = filterChain ? petitions.filter((p) => p.chain === filterChain) : petitions;
      const sorted = filtered
        .map(clonePetition)
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return { ok: true, petitions: sorted };
    } catch (err) {
      return { ok: false, reason: "storage-error", detail: errorMessage(err) };
    }
  }

  function create(input) {
    return enqueue(async () => {
      if (!input || typeof input !== "object") {
        return { ok: false, reason: "invalid-input", detail: "Missing petition data" };
      }
      const title = typeof input.title === "string" ? input.title.trim() : "";
      const statement = typeof input.statement === "string" ? input.statement.trim() : "";
      if (!title || title.length > MAX_TITLE_LENGTH) {
        return { ok: false, reason: "invalid-input", detail: `Title must be 1-${MAX_TITLE_LENGTH} characters.` };
      }
      if (!statement || statement.length > MAX_STATEMENT_LENGTH) {
        return {
          ok: false,
          reason: "invalid-input",
          detail: `Statement must be 1-${MAX_STATEMENT_LENGTH} characters.`,
        };
      }
      const chain = normalizeChain(input.chain);
      if (!chain) {
        return { ok: false, reason: "unsupported-chain", detail: `Unsupported chain: ${String(input.chain)}` };
      }
      const creatorZnsName = normalizeZnsName(input.creatorZnsName);
      if (!creatorZnsName) {
        return { ok: false, reason: "invalid-name", detail: "Creator ZNS name is invalid." };
      }
      const petitionAddress = typeof input.petitionAddress === "string" ? input.petitionAddress.trim() : "";
      if (!isPlausibleUnifiedAddressForChain(petitionAddress, chain)) {
        return {
          ok: false,
          reason: "invalid-address",
          detail: "Petition address must be a valid Unified Address for the selected chain.",
        };
      }
      const createdAt =
        typeof input.createdAt === "string" && input.createdAt.trim() && !Number.isNaN(Date.parse(input.createdAt))
          ? input.createdAt.trim()
          : now();

      const petitionId = computePetitionId({ title, statement, petitionAddress, createdAt });
      const petition = {
        petitionId,
        title,
        statement,
        creatorZnsName,
        petitionAddress,
        chain,
        createdAt,
        signatures: [],
      };

      try {
        const petitions = await loadAll();
        if (petitions.some((p) => p.petitionId === petitionId)) {
          return { ok: false, reason: "duplicate-petition", detail: `Petition ${petitionId} already exists.` };
        }
        petitions.push(petition);
        await saveAll(petitions);
        return { ok: true, petition: clonePetition(petition) };
      } catch (err) {
        return { ok: false, reason: "storage-error", detail: errorMessage(err) };
      }
    });
  }

  function recordSignature(input) {
    return enqueue(async () => {
      if (!input || typeof input !== "object" || typeof input.petitionId !== "string") {
        return { ok: false, reason: "petition-not-found", detail: "Missing petitionId" };
      }
      let petitions;
      try {
        petitions = await loadAll();
      } catch (err) {
        return { ok: false, reason: "storage-error", detail: errorMessage(err) };
      }

      const idx = petitions.findIndex((p) => p.petitionId === input.petitionId);
      if (idx < 0) {
        return { ok: false, reason: "petition-not-found", detail: `Petition ${input.petitionId} not found.` };
      }
      const petition = petitions[idx];

      const normalizedName = normalizeZnsName(input.znsName);
      if (!normalizedName) {
        return { ok: false, reason: "invalid-name", detail: "Invalid ZNS signer name." };
      }

      const expectedMemo = buildPetitionSignMemo(petition.petitionId, normalizedName);
      if (input.memo !== undefined && input.memo !== null) {
        if (cleanMemo(input.memo) !== expectedMemo) {
          return {
            ok: false,
            reason: "invalid-memo",
            detail: `Memo must match canonical format: ${expectedMemo}`,
          };
        }
      }

      let normalizedTxid = null;
      if (input.txid !== undefined && input.txid !== null && input.txid !== "") {
        if (typeof input.txid !== "string" || !TXID_RE.test(input.txid.trim())) {
          return { ok: false, reason: "invalid-txid", detail: "Transaction ID must be 64 hexadecimal characters." };
        }
        normalizedTxid = input.txid.trim().toLowerCase();
      }

      const existingIdx = petition.signatures.findIndex(
        (sig) => normalizeZnsName(sig.znsName) === normalizedName,
      );
      const canAttachTxid =
        existingIdx >= 0 &&
        Boolean(input.attachTxid) &&
        petition.signatures[existingIdx].txid === null &&
        normalizedTxid !== null;

      if (existingIdx >= 0 && !canAttachTxid) {
        return {
          ok: false,
          reason: "duplicate-signature",
          detail: `${normalizedName}.zcash has already signed this petition.`,
        };
      }

      const shouldVerify = input.verifyOwnershipViaNym !== false;
      const providedAddress = typeof input.address === "string" ? input.address.trim() : "";
      let signerAddress = "";
      let transport;

      if (shouldVerify) {
        if (typeof resolveZns !== "function") {
          return { ok: false, reason: "mixnet-error", detail: "ZNS resolver is unavailable." };
        }
        const resolved = await resolveZns(normalizedName, petition.chain, { fresh: true });
        transport = resolved && resolved.transport;
        if (!resolved || !resolved.ok) {
          if (resolved && resolved.reason === "not-found") {
            return {
              ok: false,
              reason: "zns-not-found",
              transport,
              detail: `${normalizedName}.zcash is not registered on ${petition.chain}.`,
            };
          }
          return {
            ok: false,
            reason: (resolved && resolved.reason) || "network",
            transport,
            detail: resolved && resolved.detail,
          };
        }
        if (providedAddress && providedAddress !== resolved.address) {
          return {
            ok: false,
            reason: "ownership-mismatch",
            transport,
            detail: `${normalizedName}.zcash resolves to a different Unified Address than supplied.`,
          };
        }
        signerAddress = resolved.address;
      } else {
        if (!isPlausibleUnifiedAddressForChain(providedAddress, petition.chain)) {
          return {
            ok: false,
            reason: "ownership-mismatch",
            detail: "Valid Unified Address required when skipping live resolution.",
          };
        }
        signerAddress = providedAddress;
      }

      const timestamp = now();
      let signature;
      if (canAttachTxid) {
        const existing = petition.signatures[existingIdx];
        if (existing.address !== signerAddress) {
          return {
            ok: false,
            reason: "ownership-mismatch",
            transport,
            detail: `${normalizedName}.zcash now resolves to a different Unified Address than when prepared.`,
          };
        }
        signature = {
          ...existing,
          txid: normalizedTxid,
          status: shouldVerify ? "verified" : "unverified",
          lastVerifiedAt: shouldVerify ? timestamp : existing.lastVerifiedAt,
        };
        petition.signatures[existingIdx] = signature;
      } else {
        signature = {
          znsName: normalizedName,
          address: signerAddress,
          memo: expectedMemo,
          txid: normalizedTxid,
          signedAt: timestamp,
          status: shouldVerify ? (normalizedTxid ? "verified" : "pending-tx") : "unverified",
          lastVerifiedAt: shouldVerify ? timestamp : null,
        };
        petition.signatures.push(signature);
      }

      try {
        await saveAll(petitions);
      } catch (err) {
        return { ok: false, reason: "storage-error", transport, detail: errorMessage(err) };
      }

      const out = {
        ok: true,
        petition: clonePetition(petition),
        signature: { ...signature },
      };
      if (transport) out.transport = transport;
      return out;
    });
  }

  function verify(input) {
    return enqueue(async () => {
      if (!input || typeof input !== "object" || typeof input.petitionId !== "string") {
        return { ok: false, reason: "petition-not-found", detail: "Missing petitionId" };
      }
      let petitions;
      try {
        petitions = await loadAll();
      } catch (err) {
        return { ok: false, reason: "storage-error", detail: errorMessage(err) };
      }

      const idx = petitions.findIndex((p) => p.petitionId === input.petitionId);
      if (idx < 0) {
        return { ok: false, reason: "petition-not-found", detail: `Petition ${input.petitionId} not found.` };
      }
      const petition = petitions[idx];
      const expectedId = computePetitionId(petition);
      const petitionIdValid = expectedId === petition.petitionId;
      const verifiedAt = now();
      const txMemos = input.txMemos && typeof input.txMemos === "object" ? input.txMemos : null;

      let observedTransport = typeof getTransport === "function" ? getTransport() : "nym";
      let verifiedCount = 0;
      let pendingCount = 0;
      let invalidCount = 0;
      const results = [];

      for (let i = 0; i < petition.signatures.length; i += 1) {
        const sig = petition.signatures[i];
        const normalizedName = normalizeZnsName(sig.znsName);
        const expectedMemo = normalizedName ? buildPetitionSignMemo(petition.petitionId, normalizedName) : null;
        const memoValid = Boolean(expectedMemo && cleanMemo(sig.memo) === expectedMemo);

        let txMemoMatched = null;
        if (sig.txid && txMemos && Object.prototype.hasOwnProperty.call(txMemos, sig.txid)) {
          txMemoMatched = Boolean(expectedMemo && cleanMemo(txMemos[sig.txid]) === expectedMemo);
        }

        if (!petitionIdValid) {
          invalidCount += 1;
          const detail = "Petition contents do not match SHA-256 petitionId";
          petition.signatures[i] = {
            ...sig,
            status: "mismatch",
            lastVerifiedAt: verifiedAt,
            verificationDetail: detail,
          };
          results.push({
            znsName: normalizedName || sig.znsName,
            address: sig.address,
            resolvedAddress: null,
            txid: sig.txid,
            memoValid,
            txMemoMatched,
            status: "mismatch",
            detail,
          });
          continue;
        }

        if (!normalizedName) {
          invalidCount += 1;
          petition.signatures[i] = {
            ...sig,
            status: "mismatch",
            lastVerifiedAt: verifiedAt,
            verificationDetail: "Invalid ZNS name",
          };
          results.push({
            znsName: sig.znsName,
            address: sig.address,
            resolvedAddress: null,
            txid: sig.txid,
            memoValid: false,
            txMemoMatched,
            status: "mismatch",
            detail: "Invalid ZNS name",
          });
          continue;
        }

        const resolved = await resolveZns(normalizedName, petition.chain, { fresh: true });
        if (resolved && resolved.transport) observedTransport = resolved.transport;

        if (resolved && !resolved.ok && resolved.reason === "mixnet-not-ready") {
          return {
            ok: false,
            reason: "mixnet-not-ready",
            transport: "nym",
            detail: resolved.detail,
          };
        }

        let status;
        let detail;
        let resolvedAddress = null;

        if (!memoValid) {
          status = "mismatch";
          detail = "Signature memo does not match canonical petition format";
        } else if (txMemoMatched === false) {
          status = "mismatch";
          detail = "On-chain transaction memo does not match canonical petition memo";
        } else if (!resolved || !resolved.ok) {
          if (resolved && resolved.reason === "not-found") {
            status = "revoked";
            detail = "ZNS name is no longer registered";
          } else {
            status = "unverified";
            detail = (resolved && resolved.detail) || "Lookup failed";
          }
        } else {
          resolvedAddress = resolved.address;
          if (resolved.address !== sig.address) {
            status = "mismatch";
            detail = "ZNS name now resolves to a different Unified Address";
          } else if (!sig.txid) {
            status = "pending-tx";
            detail = "ZNS ownership matches; awaiting confirmed txid";
          } else {
            status = "verified";
          }
        }

        if (status === "verified") verifiedCount += 1;
        else if (status === "pending-tx") pendingCount += 1;
        else invalidCount += 1;

        petition.signatures[i] = {
          ...sig,
          status,
          lastVerifiedAt: verifiedAt,
          ...(detail ? { verificationDetail: detail } : { verificationDetail: undefined }),
        };

        results.push({
          znsName: normalizedName,
          address: sig.address,
          resolvedAddress,
          txid: sig.txid,
          memoValid,
          txMemoMatched,
          status,
          ...(detail ? { detail } : {}),
        });
      }

      try {
        await saveAll(petitions);
      } catch (err) {
        return { ok: false, reason: "storage-error", transport: observedTransport, detail: errorMessage(err) };
      }

      return {
        ok: true,
        petition: clonePetition(petition),
        petitionIdValid,
        verifiedCount,
        pendingCount,
        invalidCount,
        results,
        transport: observedTransport,
        verifiedAt,
      };
    });
  }

  function importPetition(input) {
    return enqueue(async () => {
      const incoming = input && input.petition;
      if (!incoming || typeof incoming !== "object") {
        return { ok: false, reason: "invalid-input", detail: "Missing petition payload" };
      }
      const title = typeof incoming.title === "string" ? incoming.title.trim() : "";
      const statement = typeof incoming.statement === "string" ? incoming.statement.trim() : "";
      const createdAt = typeof incoming.createdAt === "string" ? incoming.createdAt.trim() : "";
      if (!title || title.length > MAX_TITLE_LENGTH || !statement || statement.length > MAX_STATEMENT_LENGTH || !createdAt) {
        return { ok: false, reason: "invalid-input", detail: "Petition title, statement, or createdAt is invalid." };
      }
      const chain = normalizeChain(incoming.chain);
      if (!chain) {
        return { ok: false, reason: "unsupported-chain", detail: `Unsupported chain: ${String(incoming.chain)}` };
      }
      const creatorZnsName = normalizeZnsName(incoming.creatorZnsName);
      if (!creatorZnsName) {
        return { ok: false, reason: "invalid-input", detail: "Creator ZNS name is invalid." };
      }
      const petitionAddress = typeof incoming.petitionAddress === "string" ? incoming.petitionAddress.trim() : "";
      if (!isPlausibleUnifiedAddressForChain(petitionAddress, chain)) {
        return { ok: false, reason: "invalid-address", detail: "Petition address is invalid for its chain." };
      }

      const expectedId = computePetitionId({ title, statement, petitionAddress, createdAt });
      if (incoming.petitionId !== expectedId) {
        return {
          ok: false,
          reason: "invalid-petition-id",
          detail: "Petition ID does not match SHA-256 of petition contents.",
        };
      }

      const rawSigs = Array.isArray(incoming.signatures) ? incoming.signatures : [];
      const seenNames = new Set();
      const sanitizedSignatures = [];
      for (const rawSig of rawSigs) {
        if (!rawSig || typeof rawSig !== "object") continue;
        const normName = normalizeZnsName(rawSig.znsName);
        if (!normName || seenNames.has(normName)) continue;
        const addr = typeof rawSig.address === "string" ? rawSig.address.trim() : "";
        if (!isPlausibleUnifiedAddressForChain(addr, chain)) continue;
        const expectedMemo = buildPetitionSignMemo(expectedId, normName);
        if (cleanMemo(rawSig.memo) !== expectedMemo) continue;
        let txid = null;
        if (rawSig.txid !== undefined && rawSig.txid !== null && rawSig.txid !== "") {
          if (typeof rawSig.txid !== "string" || !TXID_RE.test(rawSig.txid.trim())) continue;
          txid = rawSig.txid.trim().toLowerCase();
        }
        seenNames.add(normName);
        sanitizedSignatures.push({
          znsName: normName,
          address: addr,
          memo: expectedMemo,
          txid,
          signedAt: typeof rawSig.signedAt === "string" && rawSig.signedAt.trim() ? rawSig.signedAt.trim() : now(),
          status: "unverified",
          lastVerifiedAt: null,
        });
      }

      try {
        const petitions = await loadAll();
        const existingIdx = petitions.findIndex((p) => p.petitionId === expectedId);
        let saved;
        let importedSignatures = 0;

        if (existingIdx >= 0) {
          const existing = petitions[existingIdx];
          const existingNames = new Set(existing.signatures.map((s) => normalizeZnsName(s.znsName)));
          for (const sig of sanitizedSignatures) {
            if (!existingNames.has(sig.znsName)) {
              existing.signatures.push(sig);
              existingNames.add(sig.znsName);
              importedSignatures += 1;
            }
          }
          saved = existing;
        } else {
          saved = {
            petitionId: expectedId,
            title,
            statement,
            creatorZnsName,
            petitionAddress,
            chain,
            createdAt,
            signatures: sanitizedSignatures,
          };
          petitions.push(saved);
          importedSignatures = sanitizedSignatures.length;
        }

        await saveAll(petitions);
        return { ok: true, petition: clonePetition(saved), importedSignatures };
      } catch (err) {
        return { ok: false, reason: "storage-error", detail: errorMessage(err) };
      }
    });
  }

  return {
    list,
    create,
    recordSignature,
    verify,
    importPetition,
  };
}

module.exports = {
  STORE_VERSION,
  MAX_TITLE_LENGTH,
  MAX_STATEMENT_LENGTH,
  TXID_RE,
  computePetitionId,
  buildPetitionSignMemo,
  createZnsPetitionsStore,
};
