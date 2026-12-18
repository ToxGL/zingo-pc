import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";
import {
  UnifiedAddressClass,
  ValueTransferClass,
  ValueTransferKindEnum,
  ValueTransferStatusEnum,
} from "../appstate";

export const PETITION_SIGN_AMOUNT_ZEC = "0.0001";
export const PETITION_PROOF_SCHEMA = "zns-petition-proof/v1";
export const PETITION_ID_HEX_LENGTH = 16;
export const PETITION_MEMO_PREFIX = "ZNS:petition:sign:";
export const MAX_PETITION_TITLE_LENGTH = 140;
export const MAX_PETITION_STATEMENT_LENGTH = 2000;

const ZNS_BARE_NAME_RE = /^[a-z0-9]{1,62}$/;
const ZNS_ALIAS_RE = /^([a-z0-9]{1,62})\.(?:zcash|zec)$/i;
const PETITION_ID_RE = /^[a-f0-9]{16}$/i;
const TXID_HEX_RE = /^[a-f0-9]{64}$/i;
const PETITION_MEMO_RE = /^ZNS:petition:sign:([a-f0-9]{16}):([a-z0-9]{1,62})$/;
const MAINNET_UA_RE = /^u1[0-9a-z]{10,}$/i;
const TESTNET_UA_RE = /^utest1[0-9a-z]{10,}$/i;

export type PrivacyTransport = "nym" | "clearnet";
export type PetitionChain = "main" | "test";
export type PetitionSignatureStatus = "verified" | "pending-tx" | "mismatch" | "revoked" | "unverified";

export type ZnsPetitionSignature = {
  znsName: string;
  address: string;
  memo: string;
  txid: string | null;
  signedAt: string;
  status: PetitionSignatureStatus;
  lastVerifiedAt: string | null;
  verificationDetail?: string;
};

export type ZnsPetition = {
  petitionId: string;
  title: string;
  statement: string;
  creatorZnsName: string;
  petitionAddress: string;
  chain: PetitionChain;
  createdAt: string;
  signatures: ZnsPetitionSignature[];
};

export type PrefillSendState = {
  to: string;
  amount?: string;
  memo?: string;
  label?: string;
  message?: string;
  kind?: "zns-claim" | "zns-petition";
  petitionId?: string;
  znsName?: string;
  returnTo?: string;
};

export type ZnsResolveIpcResponse =
  | {
      ok: true;
      address: string;
      name?: string;
      txid?: string;
      height?: number;
      expiresAt?: string;
      transport?: PrivacyTransport;
      cached?: boolean;
      resolvedAt?: number;
    }
  | {
      ok: false;
      reason: "invalid-name" | "unsupported-chain" | "not-found" | "mixnet-not-ready" | "mixnet-error" | "network";
      transport?: PrivacyTransport;
      detail?: string;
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
  links: Array<{ platform: string; label: string; url: string }>;
};

export type ZcashMeLookupIpcResponse =
  | {
      ok: true;
      profile: ZcashMeProfile;
      transport: PrivacyTransport;
      cached?: boolean;
      fetchedAt: number;
    }
  | {
      ok: false;
      reason: "invalid-username" | "not-found" | "mixnet-not-ready" | "mixnet-error" | "network" | "parse-error";
      transport: PrivacyTransport;
      detail?: string;
    };

export type PetitionListIpcResponse =
  | { ok: true; petitions: ZnsPetition[] }
  | { ok: false; reason: string; detail?: string };

export type PetitionCreateIpcResponse =
  | { ok: true; petition: ZnsPetition }
  | {
      ok: false;
      reason:
        | "invalid-input"
        | "invalid-name"
        | "invalid-address"
        | "unsupported-chain"
        | "duplicate-petition"
        | "storage-error";
      detail?: string;
    };

export type PetitionRecordSignatureIpcResponse =
  | {
      ok: true;
      petition: ZnsPetition;
      signature: ZnsPetitionSignature;
      transport?: PrivacyTransport;
    }
  | {
      ok: false;
      reason:
        | "petition-not-found"
        | "invalid-name"
        | "invalid-txid"
        | "invalid-memo"
        | "duplicate-signature"
        | "zns-not-found"
        | "ownership-mismatch"
        | "mixnet-not-ready"
        | "mixnet-error"
        | "network"
        | "storage-error";
      transport?: PrivacyTransport;
      detail?: string;
    };

export type PetitionVerifyEntry = {
  znsName: string;
  address: string;
  resolvedAddress: string | null;
  txid: string | null;
  memoValid: boolean;
  txMemoMatched: boolean | null;
  status: PetitionSignatureStatus;
  detail?: string;
};

export type PetitionVerifyIpcResponse =
  | {
      ok: true;
      petition: ZnsPetition;
      petitionIdValid: boolean;
      verifiedCount: number;
      pendingCount: number;
      invalidCount: number;
      results: PetitionVerifyEntry[];
      transport: PrivacyTransport;
      verifiedAt: string;
    }
  | {
      ok: false;
      reason: "petition-not-found" | "mixnet-not-ready" | "mixnet-error" | "network" | "storage-error";
      transport?: PrivacyTransport;
      detail?: string;
    };

export type PetitionImportIpcResponse =
  | {
      ok: true;
      petition: ZnsPetition;
      importedSignatures: number;
    }
  | {
      ok: false;
      reason: "invalid-input" | "invalid-petition-id" | "invalid-address" | "unsupported-chain" | "storage-error";
      detail?: string;
    };

export type ZcashMeBadgeInfo = {
  username: string;
  displayName: string | null;
  address: string | null;
  addressVerified: boolean;
  znsActive: boolean;
  addressMatches: boolean;
  transport: PrivacyTransport;
};

export type WalletOwnershipCheckResult =
  | { owned: true; method: "check-my-address" | "wallet-ua-list" }
  | { owned: false; reason: "not-owned" | "check-failed"; detail?: string };

export type MatchedPetitionTransfer = {
  txid: string;
  znsName: string;
  memo: string;
  status: ValueTransferStatusEnum;
  confirmations: number;
  time: number;
  amount: number;
  addressMatched: boolean;
};

export type PetitionProofBundle = {
  schema: typeof PETITION_PROOF_SCHEMA;
  exportedAt: string;
  canonicalMemoFormat: string;
  petition: ZnsPetition;
};

export type ParseImportResult =
  | { ok: true; petition: ZnsPetition }
  | {
      ok: false;
      reason:
        | "invalid-json"
        | "invalid-schema"
        | "invalid-petition-id"
        | "invalid-address"
        | "unsupported-chain"
        | "duplicate-signatures";
      detail: string;
    };

/**
 * Canonical ZNS name normalization for petitions.
 * Accepts "Alice.ZEC", "alice.zcash", or bare "alice" -> "alice".
 * Rejects unsupported suffixes (e.g. ".com"), invalid chars, or empty strings.
 */
export function normalizeZnsName(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (trimmed.includes(".")) {
    const match = trimmed.match(ZNS_ALIAS_RE);
    return match ? match[1].toLowerCase() : null;
  }
  const lower = trimmed.toLowerCase();
  return ZNS_BARE_NAME_RE.test(lower) ? lower : null;
}

export function formatZnsDisplay(nameOrAlias: string): string {
  const normalized = normalizeZnsName(nameOrAlias);
  return normalized ? `${normalized}.zcash` : nameOrAlias.trim();
}

export function isSupportedPetitionChain(chain: string): chain is PetitionChain {
  return chain === "main" || chain === "test";
}

export function isValidPetitionAddress(address: string, chain: PetitionChain): boolean {
  const trimmed = address.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  return chain === "main" ? MAINNET_UA_RE.test(trimmed) : TESTNET_UA_RE.test(trimmed);
}

export function isValidTxid(txid: string): boolean {
  return TXID_HEX_RE.test(txid.trim());
}

/**
 * Deterministic petition ID = first 16 lowercase hex chars of
 * SHA-256(`${title}\n${statement}\n${petitionAddress}\n${createdAt}`).
 */
export function computePetitionId(
  title: string,
  statement: string,
  petitionAddress: string,
  createdAt: string,
): string {
  const payload = `${title}\n${statement}\n${petitionAddress}\n${createdAt}`;
  return bytesToHex(sha256(utf8ToBytes(payload))).slice(0, PETITION_ID_HEX_LENGTH);
}

export function verifyPetitionIdIntegrity(
  petition: Pick<ZnsPetition, "petitionId" | "title" | "statement" | "petitionAddress" | "createdAt">,
): boolean {
  if (!PETITION_ID_RE.test(petition.petitionId)) return false;
  const expected = computePetitionId(
    petition.title,
    petition.statement,
    petition.petitionAddress,
    petition.createdAt,
  );
  return petition.petitionId.toLowerCase() === expected;
}

/** Canonical shielded signature memo: `ZNS:petition:sign:<petitionId>:<normalizedZnsName>`. */
export function buildPetitionSignMemo(petitionId: string, znsName: string): string | null {
  const cleanId = petitionId.trim().toLowerCase();
  if (!PETITION_ID_RE.test(cleanId)) return null;
  const normalized = normalizeZnsName(znsName);
  if (!normalized) return null;
  return `${PETITION_MEMO_PREFIX}${cleanId}:${normalized}`;
}

export function parsePetitionSignMemo(memo: string): { petitionId: string; znsName: string } | null {
  const match = memo.replace(/\0+$/, "").trim().match(PETITION_MEMO_RE);
  if (!match) return null;
  return {
    petitionId: match[1].toLowerCase(),
    znsName: match[2].toLowerCase(),
  };
}

/** Returns an existing signature if `znsName` (any case or .zcash/.zec variant) already signed. */
export function findDuplicateSignature(petition: ZnsPetition, znsName: string): ZnsPetitionSignature | null {
  const normalized = normalizeZnsName(znsName);
  if (!normalized) return null;
  return petition.signatures.find((sig) => normalizeZnsName(sig.znsName) === normalized) ?? null;
}

export function buildPetitionPrefillSend(
  petition: ZnsPetition,
  znsName: string,
  returnTo = "/petitions",
): PrefillSendState | null {
  const normalized = normalizeZnsName(znsName);
  if (!normalized) return null;
  const memo = buildPetitionSignMemo(petition.petitionId, normalized);
  if (!memo) return null;
  return {
    to: petition.petitionAddress,
    amount: PETITION_SIGN_AMOUNT_ZEC,
    memo,
    label: `Petition: ${petition.title}`,
    message: `Sign petition "${petition.title}" as ${normalized}.zcash`,
    kind: "zns-petition",
    petitionId: petition.petitionId,
    znsName: normalized,
    returnTo,
  };
}

/**
 * Verifies whether the active Zingo wallet controls `resolvedAddress`.
 * Uses `native.check_my_address` authoritatively (covers diversified UAs),
 * falling back to `addressesUnified` when native check is unavailable.
 */
export async function verifyLocalWalletOwnership(
  resolvedAddress: string,
  walletUnifiedAddresses: readonly Pick<UnifiedAddressClass, "encoded_address">[],
  checkMyAddress?: (address: string) => Promise<string>,
): Promise<WalletOwnershipCheckResult> {
  const target = resolvedAddress.trim();
  if (!target) {
    return { owned: false, reason: "not-owned", detail: "Empty address" };
  }

  const inWalletList = walletUnifiedAddresses.some((ua) => ua.encoded_address === target);

  if (checkMyAddress) {
    try {
      const raw = await checkMyAddress(target);
      if (typeof raw === "string" && raw.trim().length > 0) {
        const parsed: { is_wallet_address?: boolean } = JSON.parse(raw);
        if (typeof parsed.is_wallet_address === "boolean") {
          return parsed.is_wallet_address
            ? { owned: true, method: "check-my-address" }
            : { owned: false, reason: "not-owned" };
        }
      }
    } catch (err) {
      if (inWalletList) {
        return { owned: true, method: "wallet-ua-list" };
      }
      const detail = err instanceof Error ? err.message : String(err);
      return { owned: false, reason: "check-failed", detail };
    }
  }

  return inWalletList ? { owned: true, method: "wallet-ua-list" } : { owned: false, reason: "not-owned" };
}

/**
 * Finds real wallet history transfers whose shielded memo matches
 * `ZNS:petition:sign:<petitionId>:<znsName>`.
 */
export function findMatchingPetitionTransfers(
  petition: ZnsPetition,
  valueTransfers: readonly ValueTransferClass[],
  filterZnsName?: string,
): MatchedPetitionTransfer[] {
  const filterNorm = filterZnsName ? normalizeZnsName(filterZnsName) : null;
  const matches: MatchedPetitionTransfer[] = [];
  const seenTxids = new Set<string>();

  for (const vt of valueTransfers) {
    if (!vt.txid || !isValidTxid(vt.txid)) continue;
    if (vt.status === ValueTransferStatusEnum.failed || vt.type === ValueTransferKindEnum.rejection) continue;
    if (!Array.isArray(vt.memos) || vt.memos.length === 0) continue;

    for (const rawMemo of vt.memos) {
      if (typeof rawMemo !== "string") continue;
      const parsed = parsePetitionSignMemo(rawMemo);
      if (!parsed || parsed.petitionId !== petition.petitionId.toLowerCase()) continue;
      if (filterNorm && parsed.znsName !== filterNorm) continue;

      const dedupeKey = `${vt.txid.toLowerCase()}:${parsed.znsName}`;
      if (seenTxids.has(dedupeKey)) continue;
      seenTxids.add(dedupeKey);

      matches.push({
        txid: vt.txid,
        znsName: parsed.znsName,
        memo: rawMemo.trim(),
        status: vt.status,
        confirmations: vt.confirmations,
        time: vt.time,
        amount: vt.amount,
        addressMatched: !vt.address || vt.address === petition.petitionAddress,
      });
    }
  }

  return matches.sort((a, b) => {
    const aConfirmed = a.status === ValueTransferStatusEnum.confirmed ? 1 : 0;
    const bConfirmed = b.status === ValueTransferStatusEnum.confirmed ? 1 : 0;
    if (aConfirmed !== bConfirmed) return bConfirmed - aConfirmed;
    return b.time - a.time;
  });
}

/** Maps txid -> canonical memo for every wallet transfer matching `petition.petitionId`. */
export function buildTxMemosMap(
  petition: ZnsPetition,
  valueTransfers: readonly ValueTransferClass[],
): Record<string, string> {
  const matches = findMatchingPetitionTransfers(petition, valueTransfers);
  const map: Record<string, string> = {};
  for (const match of matches) {
    if (!map[match.txid]) {
      map[match.txid] = match.memo;
    }
  }
  return map;
}

export function deriveZcashMeBadge(
  response: ZcashMeLookupIpcResponse,
  recordedAddress: string,
): ZcashMeBadgeInfo | null {
  if (!response.ok) return null;
  const { profile, transport } = response;
  return {
    username: profile.username,
    displayName: profile.displayName,
    address: profile.address,
    addressVerified: Boolean(profile.addressVerified),
    znsActive: Boolean(profile.znsActive),
    addressMatches: Boolean(profile.address && profile.address === recordedAddress),
    transport,
  };
}

export function summarizeSignatureCounts(petition: ZnsPetition): {
  total: number;
  verified: number;
  pending: number;
  issues: number;
} {
  let verified = 0;
  let pending = 0;
  let issues = 0;
  for (const sig of petition.signatures) {
    if (sig.status === "verified") verified += 1;
    else if (sig.status === "pending-tx") pending += 1;
    else if (sig.status === "mismatch" || sig.status === "revoked") issues += 1;
  }
  return {
    total: petition.signatures.length,
    verified,
    pending,
    issues,
  };
}

export function serializePetitionProof(petition: ZnsPetition, exportedAt = new Date().toISOString()): string {
  const bundle: PetitionProofBundle = {
    schema: PETITION_PROOF_SCHEMA,
    exportedAt,
    canonicalMemoFormat: `${PETITION_MEMO_PREFIX}<petitionId>:<normalizedZnsName>`,
    petition,
  };
  return JSON.stringify(bundle, null, 2);
}

const VALID_STATUSES = new Set<PetitionSignatureStatus>([
  "verified",
  "pending-tx",
  "mismatch",
  "revoked",
  "unverified",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Parses and validates an exported Petition Proof JSON bundle (or bare ZnsPetition).
 * Strictly checks SHA-256 petitionId integrity and blocks duplicate normalized signers.
 */
export function parsePetitionImportJson(raw: string): ParseImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "invalid-json", detail: "Could not parse JSON input." };
  }

  if (!isRecord(parsed)) {
    return { ok: false, reason: "invalid-schema", detail: "JSON root must be an object." };
  }

  const candidate = isRecord(parsed.petition) ? parsed.petition : parsed;
  const petitionId = typeof candidate.petitionId === "string" ? candidate.petitionId.trim().toLowerCase() : "";
  const title = typeof candidate.title === "string" ? candidate.title : "";
  const statement = typeof candidate.statement === "string" ? candidate.statement : "";
  const rawCreator = typeof candidate.creatorZnsName === "string" ? candidate.creatorZnsName : "";
  const petitionAddress = typeof candidate.petitionAddress === "string" ? candidate.petitionAddress.trim() : "";
  const chain = typeof candidate.chain === "string" ? candidate.chain.trim() : "";
  const createdAt = typeof candidate.createdAt === "string" ? candidate.createdAt.trim() : "";

  if (!title.trim() || !statement.trim() || !createdAt || !petitionId) {
    return {
      ok: false,
      reason: "invalid-schema",
      detail: "Petition JSON is missing required fields (petitionId, title, statement, createdAt).",
    };
  }

  const creatorZnsName = normalizeZnsName(rawCreator);
  if (!creatorZnsName) {
    return { ok: false, reason: "invalid-schema", detail: "Invalid creator ZNS name." };
  }

  if (!isSupportedPetitionChain(chain)) {
    return { ok: false, reason: "unsupported-chain", detail: `Unsupported chain "${chain}".` };
  }

  if (!isValidPetitionAddress(petitionAddress, chain)) {
    return {
      ok: false,
      reason: "invalid-address",
      detail: "Petition address is not a valid shielded Unified Address for this network.",
    };
  }

  if (
    !verifyPetitionIdIntegrity({
      petitionId,
      title,
      statement,
      petitionAddress,
      createdAt,
    })
  ) {
    return {
      ok: false,
      reason: "invalid-petition-id",
      detail: "Petition ID does not match SHA-256(title, statement, petitionAddress, createdAt).",
    };
  }

  if (!Array.isArray(candidate.signatures)) {
    return { ok: false, reason: "invalid-schema", detail: "Petition signatures must be an array." };
  }

  const seenSigners = new Set<string>();
  const signatures: ZnsPetitionSignature[] = [];

  for (const item of candidate.signatures) {
    if (!isRecord(item)) {
      return { ok: false, reason: "invalid-schema", detail: "Invalid signature entry in JSON." };
    }
    const znsName = typeof item.znsName === "string" ? normalizeZnsName(item.znsName) : null;
    const address = typeof item.address === "string" ? item.address.trim() : "";
    const memo = typeof item.memo === "string" ? item.memo.trim() : "";
    const txid = item.txid === null || item.txid === undefined || item.txid === "" ? null : String(item.txid).trim();
    const signedAt = typeof item.signedAt === "string" && item.signedAt.trim() ? item.signedAt.trim() : createdAt;
    const rawStatus = typeof item.status === "string" ? (item.status as PetitionSignatureStatus) : "unverified";
    const status: PetitionSignatureStatus = VALID_STATUSES.has(rawStatus) ? rawStatus : "unverified";
    const lastVerifiedAt = typeof item.lastVerifiedAt === "string" ? item.lastVerifiedAt : null;
    const verificationDetail =
      typeof item.verificationDetail === "string" && item.verificationDetail.trim()
        ? item.verificationDetail.trim()
        : undefined;

    if (!znsName || !address || !memo) {
      return { ok: false, reason: "invalid-schema", detail: "Signature entry is missing znsName, address, or memo." };
    }
    if (seenSigners.has(znsName)) {
      return {
        ok: false,
        reason: "duplicate-signatures",
        detail: `Duplicate signature detected for normalized ZNS name "${znsName}".`,
      };
    }
    seenSigners.add(znsName);
    if (txid !== null && !isValidTxid(txid)) {
      return { ok: false, reason: "invalid-schema", detail: `Invalid txid for signer "${znsName}".` };
    }

    signatures.push({
      znsName,
      address,
      memo,
      txid,
      signedAt,
      status,
      lastVerifiedAt,
      verificationDetail,
    });
  }

  return {
    ok: true,
    petition: {
      petitionId,
      title,
      statement,
      creatorZnsName,
      petitionAddress,
      chain,
      createdAt,
      signatures,
    },
  };
}
