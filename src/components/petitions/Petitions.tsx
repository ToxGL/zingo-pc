import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BadgeCheckIcon,
  CheckCircle2Icon,
  DownloadIcon,
  FileSignatureIcon,
  Link2Icon,
  PlusIcon,
  RefreshCwIcon,
  ScrollTextIcon,
  SendIcon,
  ShieldAlertIcon,
  UploadIcon,
  UserCheckIcon,
} from "lucide-react";
import routes from "../../constants/routes.json";
import { ContextApp } from "../../context/ContextAppState";
import { clipboard, ipcRenderer, native } from "../../electronBridge";
import { useI18n } from "../../i18n/i18n";
import { formatDateTime } from "../../utils/dates";
import Utils from "../../utils/utils";
import { ServerChainNameEnum } from "../appstate";
import AlertBanner from "../ui/AlertBanner";
import { StatusPill, Tone } from "../ui/Badge";
import Button from "../ui/Button";
import { Card } from "../ui/Card";
import CopyInline from "../ui/CopyInline";
import { DetailList, DetailRow } from "../ui/DetailList";
import { EmptyState } from "../ui/EmptyState";
import Icon from "../ui/Icon";
import MixnetField from "../ui/MixnetField";
import { Modal } from "../ui/Modal";
import Screen from "../ui/Screen";
import Select from "../ui/Select";
import { showSnackbar } from "../ui/Snackbar";
import TextField, { TextArea } from "../ui/TextField";
import styles from "./Petitions.module.css";
import {
  MAX_PETITION_STATEMENT_LENGTH,
  MAX_PETITION_TITLE_LENGTH,
  PETITION_SIGN_AMOUNT_ZEC,
  PetitionChain,
  PetitionCreateIpcResponse,
  PetitionImportIpcResponse,
  PetitionListIpcResponse,
  PetitionRecordSignatureIpcResponse,
  PetitionSignatureStatus,
  PetitionVerifyEntry,
  PetitionVerifyIpcResponse,
  PrivacyTransport,
  ZcashMeBadgeInfo,
  ZcashMeLookupIpcResponse,
  ZnsPetition,
  ZnsPetitionSignature,
  ZnsResolveIpcResponse,
  buildPetitionPrefillSend,
  buildPetitionSignMemo,
  buildTxMemosMap,
  deriveZcashMeBadge,
  findDuplicateSignature,
  findMatchingPetitionTransfers,
  formatZnsDisplay,
  isSupportedPetitionChain,
  isValidPetitionAddress,
  isValidTxid,
  normalizeZnsName,
  parsePetitionImportJson,
  serializePetitionProof,
  summarizeSignatureCounts,
  verifyLocalWalletOwnership,
  verifyPetitionIdIntegrity,
} from "./petitionLogic";

type OwnershipCheckState =
  | { kind: "idle" }
  | {
      kind: "owned";
      normalizedName: string;
      resolvedAddress: string;
      memo: string;
      transport: PrivacyTransport;
      method: "check-my-address" | "wallet-ua-list";
    }
  | {
      kind: "mismatch";
      normalizedName: string;
      resolvedAddress: string;
      transport: PrivacyTransport;
      detail?: string;
    }
  | {
      kind: "duplicate";
      normalizedName: string;
      existing: ZnsPetitionSignature;
    }
  | {
      kind: "error";
      tone: "warning" | "danger";
      title: string;
      detail: string;
    };

type VerificationSummary = {
  petitionId: string;
  petitionIdValid: boolean;
  verifiedCount: number;
  pendingCount: number;
  invalidCount: number;
  transport: PrivacyTransport;
  verifiedAt: string;
  bySigner: Record<string, PetitionVerifyEntry>;
};

function formatIsoTimestamp(iso: string | null | undefined, language: string): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  return formatDateTime(Math.floor(ms / 1000), language);
}

function isIpcObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && "ok" in value;
}

function statusPillInfo(
  status: PetitionSignatureStatus,
  t: (key: string, opts?: Record<string, unknown>) => string,
): { tone: Tone; label: string } {
  switch (status) {
    case "verified":
      return { tone: "accent", label: t("petitions.status.verified", { defaultValue: "Verified" }) };
    case "pending-tx":
      return { tone: "warning", label: t("petitions.status.pendingTx", { defaultValue: "Prepared / Awaiting txid" }) };
    case "mismatch":
      return { tone: "danger", label: t("petitions.status.mismatch", { defaultValue: "UA Mismatch" }) };
    case "revoked":
      return { tone: "danger", label: t("petitions.status.revoked", { defaultValue: "ZNS Revoked" }) };
    default:
      return { tone: "muted", label: t("petitions.status.unverified", { defaultValue: "Unverified" }) };
  }
}

export const Petitions: React.FC = () => {
  const { addressesUnified, valueTransfers, currentWallet, info, readOnly, mixnetView } = useContext(ContextApp);
  const { t, language } = useI18n();
  const navigate = useNavigate();

  const rawChain = currentWallet?.chain_name || info?.chainName || ServerChainNameEnum.mainChainName;
  const supportedChain: PetitionChain | null = isSupportedPetitionChain(rawChain) ? rawChain : null;
  const mixnetReady = mixnetView?.statusKey === "mixnet.status.ready";
  const mixnetOff = mixnetView?.statusKey === "mixnet.status.off";

  // Petition list & selection
  const [petitions, setPetitions] = useState<ZnsPetition[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadingList, setLoadingList] = useState<boolean>(true);
  const [listError, setListError] = useState<string | null>(null);

  // Create modal state
  const [createOpen, setCreateOpen] = useState<boolean>(false);
  const [newTitle, setNewTitle] = useState<string>("");
  const [newStatement, setNewStatement] = useState<string>("");
  const [newCreatorZns, setNewCreatorZns] = useState<string>("");
  const [newPetitionAddress, setNewPetitionAddress] = useState<string>("");
  const [createBusy, setCreateBusy] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Sign petition state
  const [signerInput, setSignerInput] = useState<string>("");
  const [checkingOwnership, setCheckingOwnership] = useState<boolean>(false);
  const [ownershipState, setOwnershipState] = useState<OwnershipCheckState>({ kind: "idle" });
  const [signBusy, setSignBusy] = useState<boolean>(false);
  const [signError, setSignError] = useState<string | null>(null);
  const [showManualTx, setShowManualTx] = useState<boolean>(false);
  const [manualTxid, setManualTxid] = useState<string>("");

  // Attach txid to existing pending signature
  const [attachingSigner, setAttachingSigner] = useState<string | null>(null);
  const [attachTxidInput, setAttachTxidInput] = useState<string>("");
  const [attachBusy, setAttachBusy] = useState<boolean>(false);
  const [attachError, setAttachError] = useState<string | null>(null);

  // Re-verification state
  const [verifying, setVerifying] = useState<boolean>(false);
  const [verifySummary, setVerifySummary] = useState<VerificationSummary | null>(null);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Zcash.me badges map keyed by normalized signer ZNS name
  const [zcashMeBadges, setZcashMeBadges] = useState<Record<string, ZcashMeBadgeInfo>>({});
  const queriedZcashMeRef = useRef<Set<string>>(new Set());

  // Export & Import modals
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [importOpen, setImportOpen] = useState<boolean>(false);
  const [importText, setImportText] = useState<string>("");
  const [importBusy, setImportBusy] = useState<boolean>(false);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectedPetition = useMemo(
    () => petitions.find((p) => p.petitionId === selectedId) ?? null,
    [petitions, selectedId],
  );

  const upsertPetition = useCallback((updated: ZnsPetition) => {
    setPetitions((prev) => {
      const idx = prev.findIndex((p) => p.petitionId === updated.petitionId);
      if (idx === -1) return [updated, ...prev];
      const next = [...prev];
      next[idx] = updated;
      return next;
    });
  }, []);

  const loadPetitions = useCallback(async () => {
    setLoadingList(true);
    setListError(null);
    try {
      const opts = supportedChain ? { chain: supportedChain } : {};
      const res: unknown = await ipcRenderer.invoke("zns:petitions-list", opts);
      if (!isIpcObject(res)) {
        setPetitions([]);
        return;
      }
      const typed = res as PetitionListIpcResponse;
      if (typed.ok) {
        setPetitions(typed.petitions);
        setSelectedId((prev) => {
          if (prev && typed.petitions.some((p) => p.petitionId === prev)) return prev;
          return typed.petitions[0]?.petitionId ?? null;
        });
      } else {
        setListError(
          typed.detail || t("petitions.error.loadFailed", { defaultValue: "Could not load saved petitions." }),
        );
      }
    } catch (err) {
      setListError(
        err instanceof Error
          ? err.message
          : t("petitions.error.loadFailed", { defaultValue: "Could not load saved petitions." }),
      );
    } finally {
      setLoadingList(false);
    }
  }, [supportedChain, t]);

  useEffect(() => {
    void loadPetitions();
  }, [loadPetitions]);

  // Reset per-petition signing / attach state when selection changes
  useEffect(() => {
    setOwnershipState({ kind: "idle" });
    setSignError(null);
    setShowManualTx(false);
    setManualTxid("");
    setAttachingSigner(null);
    setAttachTxidInput("");
    setAttachError(null);
    setVerifyError(null);
  }, [selectedId]);

  const fetchZcashMeBadge = useCallback(async (znsName: string, recordedAddress: string) => {
    const normalized = normalizeZnsName(znsName);
    if (!normalized) return;
    const key = `${normalized}:${recordedAddress}`;
    if (queriedZcashMeRef.current.has(key)) return;
    queriedZcashMeRef.current.add(key);

    try {
      const res: unknown = await ipcRenderer.invoke("zcashme:lookup", normalized);
      if (!isIpcObject(res)) return;
      const badge = deriveZcashMeBadge(res as ZcashMeLookupIpcResponse, recordedAddress);
      if (badge) {
        setZcashMeBadges((prev) => ({ ...prev, [normalized]: badge }));
      }
    } catch {
      // Non-blocking enrichment; ignore lookup errors silently.
    }
  }, []);

  // Lazily enrich visible signatures with Zcash.me verified badges
  useEffect(() => {
    if (!selectedPetition) return;
    for (const sig of selectedPetition.signatures) {
      void fetchZcashMeBadge(sig.znsName, sig.address);
    }
  }, [selectedPetition, fetchZcashMeBadge]);

  // Matching real wallet transfers for the currently selected petition
  const detectedTransfers = useMemo(() => {
    if (!selectedPetition) return [];
    return findMatchingPetitionTransfers(selectedPetition, valueTransfers);
  }, [selectedPetition, valueTransfers]);

  // Transfers matching this petition that haven't been attached to a confirmed signature yet
  const unrecordedTransfers = useMemo(() => {
    if (!selectedPetition) return [];
    return detectedTransfers.filter((tr) => {
      const existing = findDuplicateSignature(selectedPetition, tr.znsName);
      if (!existing) return true;
      return existing.txid === null;
    });
  }, [selectedPetition, detectedTransfers]);

  const openCreateModal = () => {
    setNewTitle("");
    setNewStatement("");
    setNewCreatorZns("");
    setNewPetitionAddress(addressesUnified[0]?.encoded_address ?? "");
    setCreateError(null);
    setCreateOpen(true);
  };

  const handleCreatePetition = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (!supportedChain) {
      setCreateError(
        t("petitions.error.unsupportedChain", {
          defaultValue: "ZNS petitions require a Mainnet or Testnet wallet.",
        }),
      );
      return;
    }

    const title = newTitle.trim();
    const statement = newStatement.trim();
    const creator = normalizeZnsName(newCreatorZns);
    const addr = newPetitionAddress.trim();

    if (!title || !statement) {
      setCreateError(
        t("petitions.error.missingFields", { defaultValue: "Enter both a petition title and a statement." }),
      );
      return;
    }
    if (!creator) {
      setCreateError(
        t("petitions.error.invalidZnsName", {
          defaultValue: "Enter a valid ZNS name (letters/numbers only, optional .zcash or .zec suffix).",
        }),
      );
      return;
    }
    if (!isValidPetitionAddress(addr, supportedChain)) {
      setCreateError(
        t("petitions.error.invalidAddress", {
          defaultValue: "Enter a valid shielded Unified Address for the active network.",
        }),
      );
      return;
    }

    setCreateBusy(true);
    try {
      const res: unknown = await ipcRenderer.invoke("zns:petitions-create", {
        title,
        statement,
        creatorZnsName: creator,
        petitionAddress: addr,
        chain: supportedChain,
      });
      if (!isIpcObject(res)) {
        setCreateError(t("petitions.error.createFailed", { defaultValue: "Could not create petition." }));
        return;
      }
      const typed = res as PetitionCreateIpcResponse;
      if (typed.ok) {
        upsertPetition(typed.petition);
        setSelectedId(typed.petition.petitionId);
        setCreateOpen(false);
        showSnackbar(t("petitions.createdNotice", { defaultValue: "Petition created" }));
      } else {
        setCreateError(
          typed.detail ||
            t("petitions.error.createReason", {
              reason: typed.reason,
              defaultValue: `Could not create petition (${typed.reason}).`,
            }),
        );
      }
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreateBusy(false);
    }
  };

  const handleVerifyOwnership = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!selectedPetition) return;

    setSignError(null);
    const normalized = normalizeZnsName(signerInput);
    if (!normalized) {
      setOwnershipState({
        kind: "error",
        tone: "danger",
        title: t("petitions.error.invalidNameTitle", { defaultValue: "Invalid ZNS Name" }),
        detail: t("petitions.error.invalidZnsName", {
          defaultValue: "Enter a valid ZNS name (letters/numbers only, optional .zcash or .zec suffix).",
        }),
      });
      return;
    }

    const duplicate = findDuplicateSignature(selectedPetition, normalized);
    if (duplicate) {
      setOwnershipState({
        kind: "duplicate",
        normalizedName: normalized,
        existing: duplicate,
      });
      return;
    }

    setCheckingOwnership(true);
    setOwnershipState({ kind: "idle" });
    try {
      const res: unknown = await ipcRenderer.invoke("zns:resolve", normalized, selectedPetition.chain, { fresh: true });
      if (!isIpcObject(res)) {
        setOwnershipState({
          kind: "error",
          tone: "danger",
          title: t("petitions.error.resolveFailedTitle", { defaultValue: "ZNS Lookup Failed" }),
          detail: t("petitions.error.resolveFailed", { defaultValue: "Unexpected response from ZNS resolver." }),
        });
        return;
      }

      const resolveRes = res as ZnsResolveIpcResponse;
      if (!resolveRes.ok) {
        if (resolveRes.reason === "mixnet-not-ready" || resolveRes.reason === "mixnet-error") {
          setOwnershipState({
            kind: "error",
            tone: "warning",
            title: t("petitions.error.mixnetUnavailableTitle", { defaultValue: "Nym Mixnet Not Ready" }),
            detail:
              resolveRes.detail ||
              t("petitions.error.mixnetUnavailable", {
                defaultValue:
                  "ZNS resolution was paused to prevent clearnet IP leaks while Mixnet Mode is ON. Wait for Nym to finish connecting and try again.",
              }),
          });
          return;
        }
        if (resolveRes.reason === "not-found") {
          setOwnershipState({
            kind: "error",
            tone: "danger",
            title: t("petitions.error.znsNotFoundTitle", { defaultValue: "ZNS Name Not Found" }),
            detail: t("petitions.error.znsNotFound", {
              name: formatZnsDisplay(normalized),
              defaultValue: `${formatZnsDisplay(normalized)} is not registered on ZNS for this network.`,
            }),
          });
          return;
        }
        setOwnershipState({
          kind: "error",
          tone: "danger",
          title: t("petitions.error.resolveFailedTitle", { defaultValue: "ZNS Lookup Failed" }),
          detail: resolveRes.detail || resolveRes.reason,
        });
        return;
      }

      const transport: PrivacyTransport = resolveRes.transport ?? "nym";
      const ownership = await verifyLocalWalletOwnership(
        resolveRes.address,
        addressesUnified,
        native?.check_my_address,
      );

      if (!ownership.owned) {
        setOwnershipState({
          kind: "mismatch",
          normalizedName: normalized,
          resolvedAddress: resolveRes.address,
          transport,
          detail: ownership.detail,
        });
        return;
      }

      const memo = buildPetitionSignMemo(selectedPetition.petitionId, normalized);
      if (!memo) {
        setOwnershipState({
          kind: "error",
          tone: "danger",
          title: t("petitions.error.memoFailedTitle", { defaultValue: "Invalid Canonical Memo" }),
          detail: t("petitions.error.memoFailed", {
            defaultValue: "Could not build canonical shielded memo for this petition.",
          }),
        });
        return;
      }

      setOwnershipState({
        kind: "owned",
        normalizedName: normalized,
        resolvedAddress: resolveRes.address,
        memo,
        transport,
        method: ownership.method,
      });

      void fetchZcashMeBadge(normalized, resolveRes.address);
    } catch (err) {
      setOwnershipState({
        kind: "error",
        tone: "danger",
        title: t("petitions.error.resolveFailedTitle", { defaultValue: "ZNS Lookup Failed" }),
        detail: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setCheckingOwnership(false);
    }
  };

  const navigateToPrefillSend = useCallback(
    (petition: ZnsPetition, znsName: string) => {
      const prefillSend = buildPetitionPrefillSend(petition, znsName, routes.PETITIONS);
      if (!prefillSend) return;
      navigate(routes.SEND, { state: { prefillSend } });
    },
    [navigate],
  );

  const handleSignWithShieldedTx = async () => {
    if (!selectedPetition || ownershipState.kind !== "owned") return;
    if (readOnly) {
      setSignError(
        t("petitions.error.viewOnly", { defaultValue: "View-only wallets cannot send shielded transactions." }),
      );
      return;
    }

    setSignBusy(true);
    setSignError(null);
    try {
      const res: unknown = await ipcRenderer.invoke("zns:petitions-record-signature", {
        petitionId: selectedPetition.petitionId,
        znsName: ownershipState.normalizedName,
        txid: null,
        memo: ownershipState.memo,
        address: ownershipState.resolvedAddress,
        verifyOwnershipViaNym: true,
      });
      if (!isIpcObject(res)) {
        setSignError(t("petitions.error.recordFailed", { defaultValue: "Could not prepare signature." }));
        return;
      }
      const typed = res as PetitionRecordSignatureIpcResponse;
      if (!typed.ok) {
        setSignError(typed.detail || typed.reason);
        return;
      }
      upsertPetition(typed.petition);
      navigateToPrefillSend(typed.petition, ownershipState.normalizedName);
    } catch (err) {
      setSignError(err instanceof Error ? err.message : String(err));
    } finally {
      setSignBusy(false);
    }
  };

  const handleRecordConfirmedTxid = async (txidValue: string) => {
    if (!selectedPetition || ownershipState.kind !== "owned") return;
    const cleanTxid = txidValue.trim();
    if (!isValidTxid(cleanTxid)) {
      setSignError(
        t("petitions.error.invalidTxid", { defaultValue: "Transaction ID must be a 64-character hex string." }),
      );
      return;
    }

    setSignBusy(true);
    setSignError(null);
    try {
      const res: unknown = await ipcRenderer.invoke("zns:petitions-record-signature", {
        petitionId: selectedPetition.petitionId,
        znsName: ownershipState.normalizedName,
        txid: cleanTxid,
        memo: ownershipState.memo,
        address: ownershipState.resolvedAddress,
        verifyOwnershipViaNym: true,
      });
      if (!isIpcObject(res)) {
        setSignError(t("petitions.error.recordFailed", { defaultValue: "Could not record signature." }));
        return;
      }
      const typed = res as PetitionRecordSignatureIpcResponse;
      if (!typed.ok) {
        setSignError(typed.detail || typed.reason);
        return;
      }
      upsertPetition(typed.petition);
      setSignerInput("");
      setManualTxid("");
      setShowManualTx(false);
      setOwnershipState({ kind: "idle" });
      showSnackbar(t("petitions.signatureRecorded", { defaultValue: "Signature recorded" }));
    } catch (err) {
      setSignError(err instanceof Error ? err.message : String(err));
    } finally {
      setSignBusy(false);
    }
  };

  const handleAttachTxidToSigner = async (
    znsName: string,
    txidValue: string,
    opts?: { attachTxid?: boolean; memo?: string; address?: string },
  ) => {
    if (!selectedPetition) return;
    const cleanTxid = txidValue.trim();
    if (!isValidTxid(cleanTxid)) {
      setAttachError(
        t("petitions.error.invalidTxid", { defaultValue: "Transaction ID must be a 64-character hex string." }),
      );
      return;
    }

    setAttachBusy(true);
    setAttachError(null);
    try {
      const memo = opts?.memo ?? buildPetitionSignMemo(selectedPetition.petitionId, znsName) ?? undefined;
      const res: unknown = await ipcRenderer.invoke("zns:petitions-record-signature", {
        petitionId: selectedPetition.petitionId,
        znsName,
        txid: cleanTxid,
        memo,
        address: opts?.address,
        attachTxid: opts?.attachTxid ?? true,
        verifyOwnershipViaNym: true,
      });
      if (!isIpcObject(res)) {
        setAttachError(t("petitions.error.recordFailed", { defaultValue: "Could not attach transaction ID." }));
        return;
      }
      const typed = res as PetitionRecordSignatureIpcResponse;
      if (!typed.ok) {
        setAttachError(typed.detail || typed.reason);
        return;
      }
      upsertPetition(typed.petition);
      setAttachingSigner(null);
      setAttachTxidInput("");
      showSnackbar(t("petitions.txidAttached", { defaultValue: "Confirmed txid recorded" }));
    } catch (err) {
      setAttachError(err instanceof Error ? err.message : String(err));
    } finally {
      setAttachBusy(false);
    }
  };

  const handleReverifyAll = async (petitionToVerify: ZnsPetition | null = selectedPetition) => {
    if (!petitionToVerify) return;
    setVerifying(true);
    setVerifyError(null);
    try {
      const txMemos = buildTxMemosMap(petitionToVerify, valueTransfers);
      const res: unknown = await ipcRenderer.invoke("zns:petitions-verify", {
        petitionId: petitionToVerify.petitionId,
        txMemos,
      });
      if (!isIpcObject(res)) {
        setVerifyError(t("petitions.error.verifyFailed", { defaultValue: "Could not verify signatures." }));
        return;
      }
      const typed = res as PetitionVerifyIpcResponse;
      if (!typed.ok) {
        if (typed.reason === "mixnet-not-ready" || typed.reason === "mixnet-error") {
          setVerifyError(
            typed.detail ||
              t("petitions.error.mixnetUnavailable", {
                defaultValue:
                  "ZNS resolution was paused to prevent clearnet IP leaks while Mixnet Mode is ON. Wait for Nym to finish connecting and try again.",
              }),
          );
          return;
        }
        setVerifyError(typed.detail || typed.reason);
        return;
      }

      upsertPetition(typed.petition);
      const bySigner: Record<string, PetitionVerifyEntry> = {};
      for (const entry of typed.results) {
        const norm = normalizeZnsName(entry.znsName) ?? entry.znsName;
        bySigner[norm] = entry;
      }
      setVerifySummary({
        petitionId: typed.petition.petitionId,
        petitionIdValid: typed.petitionIdValid,
        verifiedCount: typed.verifiedCount,
        pendingCount: typed.pendingCount,
        invalidCount: typed.invalidCount,
        transport: typed.transport,
        verifiedAt: typed.verifiedAt,
        bySigner,
      });

      // Refresh Zcash.me badges for every signer after explicit re-verify
      queriedZcashMeRef.current.clear();
      for (const sig of typed.petition.signatures) {
        void fetchZcashMeBadge(sig.znsName, sig.address);
      }
    } catch (err) {
      setVerifyError(err instanceof Error ? err.message : String(err));
    } finally {
      setVerifying(false);
    }
  };

  const exportedJson = useMemo(
    () => (selectedPetition ? serializePetitionProof(selectedPetition) : ""),
    [selectedPetition],
  );

  const handleCopyExportJson = () => {
    if (!exportedJson) return;
    clipboard.writeText(exportedJson);
    showSnackbar(t("petitions.exportCopied", { defaultValue: "Petition JSON proof copied" }));
  };

  const handleDownloadExportJson = () => {
    if (!selectedPetition || !exportedJson) return;
    if (typeof URL.createObjectURL !== "function") {
      handleCopyExportJson();
      return;
    }
    const blob = new Blob([exportedJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `zns-petition-${selectedPetition.petitionId}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showSnackbar(t("petitions.exportDownloaded", { defaultValue: "Petition JSON proof downloaded" }));
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImportText(reader.result);
        setImportError(null);
      }
    };
    reader.onerror = () => {
      setImportError(t("petitions.error.fileReadFailed", { defaultValue: "Could not read selected file." }));
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);

    const parsed = parsePetitionImportJson(importText);
    if (!parsed.ok) {
      setImportError(parsed.detail);
      return;
    }

    setImportBusy(true);
    try {
      const res: unknown = await ipcRenderer.invoke("zns:petitions-import", { petition: parsed.petition });
      if (!isIpcObject(res)) {
        setImportError(t("petitions.error.importFailed", { defaultValue: "Could not import petition." }));
        return;
      }
      const typed = res as PetitionImportIpcResponse;
      if (!typed.ok) {
        setImportError(typed.detail || typed.reason);
        return;
      }
      upsertPetition(typed.petition);
      setSelectedId(typed.petition.petitionId);
      setImportOpen(false);
      setImportText("");
      setVerifySummary(null);
      showSnackbar(
        t("petitions.importSuccess", {
          count: typed.importedSignatures,
          defaultValue: `Petition imported (${typed.importedSignatures} signature(s)). Click Re-verify via Nym to check live ZNS ownership.`,
        }),
      );
    } catch (err) {
      setImportError(err instanceof Error ? err.message : String(err));
    } finally {
      setImportBusy(false);
    }
  };

  const activeVerifySummary =
    selectedPetition && verifySummary && verifySummary.petitionId === selectedPetition.petitionId
      ? verifySummary
      : null;

  const selectedCounts = useMemo(
    () => (selectedPetition ? summarizeSignatureCounts(selectedPetition) : null),
    [selectedPetition],
  );

  const selectedIdValid = useMemo(
    () => (selectedPetition ? verifyPetitionIdIntegrity(selectedPetition) : true),
    [selectedPetition],
  );

  const matchingTransfersForVerifiedSigner = useMemo(() => {
    if (!selectedPetition || ownershipState.kind !== "owned") return [];
    return findMatchingPetitionTransfers(selectedPetition, valueTransfers, ownershipState.normalizedName);
  }, [selectedPetition, ownershipState, valueTransfers]);

  const walletUaOptions = useMemo(
    () =>
      addressesUnified.map((ua, idx) => ({
        value: ua.encoded_address,
        label: `UA #${idx + 1} (${Utils.trimToSmall(ua.encoded_address, 8)})`,
      })),
    [addressesUnified],
  );

  const newCreatorNormalized = normalizeZnsName(newCreatorZns);

  return (
    <Screen
      title={t("petitions.title", { defaultValue: "ZNS Petitions" })}
      aside={
        <div className={styles.headAside}>
          <span className={styles.inlineStatus}>
            <span
              className={`${styles.statusDot} ${
                mixnetReady ? styles.dotNym : mixnetOff ? styles.dotWarning : styles.dotMuted
              }`}
              aria-hidden="true"
            />
            {mixnetReady
              ? t("petitions.mixnetReady", { defaultValue: "Nym Mixnet Ready" })
              : mixnetOff
                ? t("petitions.clearnetMode", { defaultValue: "Clearnet Mode" })
                : t("petitions.waitingMixnet", { defaultValue: "Waiting for Nym" })}
          </span>
          <Button
            variant="secondary"
            size="small"
            icon={UploadIcon}
            onClick={() => {
              setImportError(null);
              setImportText("");
              setImportOpen(true);
            }}
          >
            {t("petitions.importButton", { defaultValue: "Import JSON" })}
          </Button>
          <Button variant="primary" size="small" icon={PlusIcon} onClick={openCreateModal} disabled={!supportedChain}>
            {t("petitions.newButton", { defaultValue: "New Petition" })}
          </Button>
        </div>
      }
    >
      {!supportedChain && (
        <AlertBanner tone="warning" title={t("petitions.unsupportedChainTitle", { defaultValue: "Unsupported Network" })}>
          {t("petitions.error.unsupportedChain", {
            defaultValue: "ZNS petitions require a Mainnet or Testnet wallet.",
          })}
        </AlertBanner>
      )}

      {listError && (
        <AlertBanner tone="danger" title={t("petitions.error.loadTitle", { defaultValue: "Could Not Load Petitions" })}>
          {listError}
        </AlertBanner>
      )}

      <div className={styles.layout}>
        {/* Left sidebar: hairline-divided petitions list */}
        <div className={styles.sidebarCol}>
          <Card className={styles.panelCard}>
            <div className={styles.cardHeader}>
              <div className={styles.cardTitleRow}>
                <h2 className={styles.cardTitle}>
                  {t("petitions.listHeading", { defaultValue: "Petitions" })}
                </h2>
                <span className={styles.countMeta}>{petitions.length}</span>
              </div>
              {supportedChain && (
                <span className={styles.chainMeta}>
                  {supportedChain === "main"
                    ? t("petitions.chain.main", { defaultValue: "Mainnet" })
                    : t("petitions.chain.test", { defaultValue: "Testnet" })}
                </span>
              )}
            </div>

            {loadingList ? (
              <p className={styles.subtitle}>
                {t("petitions.loading", { defaultValue: "Loading petitions..." })}
              </p>
            ) : petitions.length === 0 ? (
              <EmptyState
                icon={FileSignatureIcon}
                title={t("petitions.emptyTitle", { defaultValue: "No petitions yet" })}
                action={
                  <div className={styles.actionsRow}>
                    <Button
                      variant="primary"
                      size="small"
                      icon={PlusIcon}
                      onClick={openCreateModal}
                      disabled={!supportedChain}
                    >
                      {t("petitions.newButton", { defaultValue: "New Petition" })}
                    </Button>
                    <Button
                      variant="secondary"
                      size="small"
                      icon={UploadIcon}
                      onClick={() => {
                        setImportError(null);
                        setImportText("");
                        setImportOpen(true);
                      }}
                    >
                      {t("petitions.importButton", { defaultValue: "Import JSON" })}
                    </Button>
                  </div>
                }
              >
                {t("petitions.emptyBody", {
                  defaultValue:
                    "Create a verifiable ZNS name-holder petition or import a JSON proof bundle to verify over Nym.",
                })}
              </EmptyState>
            ) : (
              <div className={styles.petitionList} role="list">
                {petitions.map((p) => {
                  const counts = summarizeSignatureCounts(p);
                  const active = p.petitionId === selectedId;
                  return (
                    <button
                      key={p.petitionId}
                      type="button"
                      role="listitem"
                      aria-current={active ? "true" : undefined}
                      className={`${styles.petitionItem} ${active ? styles.petitionItemActive : ""}`}
                      onClick={() => setSelectedId(p.petitionId)}
                    >
                      <span className={styles.petitionItemTitle}>{p.title}</span>
                      <div className={styles.petitionItemMeta}>
                        <span>{formatZnsDisplay(p.creatorZnsName)}</span>
                        <span>
                          {t("petitions.sigCountSummary", {
                            verified: counts.verified,
                            total: counts.total,
                            defaultValue: `${counts.verified}/${counts.total} verified`,
                          })}
                        </span>
                      </div>
                      <div className={styles.petitionItemMeta}>
                        <span className={styles.petitionItemId}>#{p.petitionId}</span>
                        <span>{p.chain === "main" ? "Mainnet" : "Testnet"}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </div>

        {/* Right workspace: selected petition detail, sign panel, editorial ledger & trust model */}
        <div className={styles.detailCol}>
          {selectedPetition ? (
            <>
              {/* 1. Petition header & details */}
              <Card className={styles.panelCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitleRow}>
                    <h2 className={styles.petitionTitle}>{selectedPetition.title}</h2>
                  </div>
                  <div className={styles.actionsRow}>
                    <Button
                      variant="secondary"
                      size="small"
                      icon={RefreshCwIcon}
                      busy={verifying}
                      className={mixnetReady ? styles.nymReadyAction : undefined}
                      onClick={() => void handleReverifyAll(selectedPetition)}
                    >
                      {t("petitions.reverifyButton", { defaultValue: "Re-verify all via Nym" })}
                    </Button>
                    <Button
                      variant="secondary"
                      size="small"
                      icon={DownloadIcon}
                      onClick={() => setExportOpen(true)}
                    >
                      {t("petitions.exportButton", { defaultValue: "Export Proof JSON" })}
                    </Button>
                  </div>
                </div>

                <div className={styles.metaRow}>
                  <span className={styles.znsHandle}>{formatZnsDisplay(selectedPetition.creatorZnsName)}</span>
                  <span className={styles.metaDot} aria-hidden="true">
                    ·
                  </span>
                  <span className={styles.metaMuted}>
                    {selectedPetition.chain === "main"
                      ? t("petitions.chain.main", { defaultValue: "Mainnet" })
                      : t("petitions.chain.test", { defaultValue: "Testnet" })}
                  </span>
                  <span className={styles.metaDot} aria-hidden="true">
                    ·
                  </span>
                  <span className={selectedIdValid ? styles.integrityValid : styles.integrityInvalid}>
                    <span
                      className={`${styles.statusDot} ${selectedIdValid ? styles.dotAccent : styles.dotDanger}`}
                      aria-hidden="true"
                    />
                    {selectedIdValid
                      ? t("petitions.idIntegrityValid", { defaultValue: "SHA-256 ID Valid" })
                      : t("petitions.idIntegrityInvalid", { defaultValue: "SHA-256 ID Mismatch" })}
                  </span>
                </div>

                <p className={styles.statementText}>{selectedPetition.statement}</p>

                <DetailList>
                  <DetailRow
                    label={t("petitions.field.petitionId", { defaultValue: "Petition ID (SHA-256)" })}
                    mono
                    value={
                      <span className={styles.copyValueWrap}>
                        <CopyInline
                          value={selectedPetition.petitionId}
                          display={<span className={styles.hashSingleLine}>{selectedPetition.petitionId}</span>}
                          label={t("petitions.copyPetitionId", { defaultValue: "Copy petition ID" })}
                          mono
                          note={t("petitions.copiedId", { defaultValue: "Petition ID copied" })}
                        />
                      </span>
                    }
                  />
                  <DetailRow
                    label={t("petitions.field.petitionAddress", { defaultValue: "Petition Shielded UA" })}
                    mono
                    value={
                      <span className={styles.copyValueWrap}>
                        <CopyInline
                          value={selectedPetition.petitionAddress}
                          display={
                            <span className={styles.hashSingleLine}>
                              {Utils.trimToSmall(selectedPetition.petitionAddress, 12)}
                            </span>
                          }
                          label={t("petitions.copyPetitionAddress", { defaultValue: "Copy petition address" })}
                          mono
                          note={t("petitions.copiedAddress", { defaultValue: "Petition address copied" })}
                        />
                      </span>
                    }
                  />
                  <DetailRow
                    label={t("petitions.field.createdAt", { defaultValue: "Created" })}
                    value={formatIsoTimestamp(selectedPetition.createdAt, language)}
                  />
                  <DetailRow
                    label={t("petitions.field.canonicalMemo", { defaultValue: "Canonical Memo Format" })}
                    mono
                    stack
                    value={`ZNS:petition:sign:${selectedPetition.petitionId}:<znsName>`}
                  />
                </DetailList>

                {verifyError && (
                  <AlertBanner
                    tone="warning"
                    className={styles.bannerGap}
                    title={t("petitions.verifyPausedTitle", { defaultValue: "Re-verification Paused" })}
                  >
                    {verifyError}
                  </AlertBanner>
                )}

                {activeVerifySummary && (
                  <AlertBanner
                    tone={
                      !activeVerifySummary.petitionIdValid || activeVerifySummary.invalidCount > 0
                        ? "danger"
                        : activeVerifySummary.pendingCount > 0
                          ? "warning"
                          : "info"
                    }
                    className={styles.bannerGap}
                    title={t("petitions.verifyResultTitle", { defaultValue: "Live ZNS Verification Complete" })}
                  >
                    <div>
                      {t("petitions.verifyResultBody", {
                        verified: activeVerifySummary.verifiedCount,
                        pending: activeVerifySummary.pendingCount,
                        invalid: activeVerifySummary.invalidCount,
                        defaultValue: `${activeVerifySummary.verifiedCount} verified · ${activeVerifySummary.pendingCount} awaiting txid · ${activeVerifySummary.invalidCount} mismatch/revoked`,
                      })}
                    </div>
                    <div className={styles.verifyMetaLine}>
                      <span
                        className={
                          activeVerifySummary.transport === "nym" ? styles.inlineRouteNym : styles.inlineRouteClearnet
                        }
                      >
                        <span
                          className={`${styles.statusDot} ${
                            activeVerifySummary.transport === "nym" ? styles.dotNym : styles.dotWarning
                          }`}
                          aria-hidden="true"
                        />
                        {activeVerifySummary.transport === "nym"
                          ? t("petitions.verifiedViaNym", { defaultValue: "Verified via Nym Mixnet" })
                          : t("petitions.verifiedViaClearnet", { defaultValue: "Verified via Clearnet" })}
                      </span>
                      <span className={styles.metaDot} aria-hidden="true">
                        ·
                      </span>
                      <span className={styles.sigDetailNote}>
                        {formatIsoTimestamp(activeVerifySummary.verifiedAt, language)}
                      </span>
                    </div>
                  </AlertBanner>
                )}
              </Card>

              {/* 2. Sign Petition card */}
              <Card className={styles.panelCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitleRow}>
                    <h3 className={styles.cardTitle}>
                      {t("petitions.signHeading", { defaultValue: "Sign with Your ZNS Name" })}
                    </h3>
                  </div>
                  {readOnly && (
                    <span className={styles.viewOnlyLabel}>
                      {t("petitions.viewOnlyBadge", { defaultValue: "View-only wallet" })}
                    </span>
                  )}
                </div>
                <p className={styles.subtitle}>
                  {t("petitions.signSubtitle", {
                    defaultValue:
                      "Resolve your ZNS name via Nym, verify this wallet controls the resolved Unified Address, then sign via a real shielded Zcash transaction.",
                  })}
                </p>

                <form onSubmit={handleVerifyOwnership} className={styles.signInputRow}>
                  <TextField
                    label={t("petitions.signerLabel", { defaultValue: "Your ZNS name" })}
                    placeholder="alice.zcash or alice.zec"
                    value={signerInput}
                    onChange={(e) => {
                      setSignerInput(e.target.value);
                      setOwnershipState({ kind: "idle" });
                      setSignError(null);
                    }}
                    help={
                      signerInput.trim()
                        ? normalizeZnsName(signerInput)
                          ? t("petitions.normalizedPreview", {
                              name: formatZnsDisplay(signerInput),
                              defaultValue: `Canonical signer name: ${formatZnsDisplay(signerInput)}`,
                            })
                          : t("petitions.error.invalidZnsName", {
                              defaultValue:
                                "Enter a valid ZNS name (letters/numbers only, optional .zcash or .zec suffix).",
                            })
                        : undefined
                    }
                    tone={signerInput.trim() && !normalizeZnsName(signerInput) ? "invalid" : "neutral"}
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    icon={UserCheckIcon}
                    busy={checkingOwnership}
                    disabled={!signerInput.trim()}
                    className={`${styles.verifyBtn} ${mixnetReady ? styles.nymReadyAction : ""}`}
                  >
                    {t("petitions.verifyOwnershipButton", { defaultValue: "Verify Ownership" })}
                  </Button>
                </form>

                {ownershipState.kind === "duplicate" && (
                  <AlertBanner
                    tone="warning"
                    className={styles.bannerGap}
                    title={t("petitions.duplicateTitle", { defaultValue: "Duplicate Signature Blocked" })}
                    action={
                      ownershipState.existing.txid === null && !readOnly ? (
                        <Button
                          variant="secondary"
                          size="small"
                          icon={SendIcon}
                          onClick={() => navigateToPrefillSend(selectedPetition, ownershipState.normalizedName)}
                        >
                          {t("petitions.continueSendButton", { defaultValue: "Continue to Send" })}
                        </Button>
                      ) : undefined
                    }
                  >
                    {t("petitions.duplicateBody", {
                      name: formatZnsDisplay(ownershipState.normalizedName),
                      defaultValue: `${formatZnsDisplay(ownershipState.normalizedName)} has already signed this petition. Each ZNS name (across .zcash, .zec, and case variants) can only sign once.`,
                    })}
                  </AlertBanner>
                )}

                {ownershipState.kind === "error" && (
                  <AlertBanner tone={ownershipState.tone} className={styles.bannerGap} title={ownershipState.title}>
                    {ownershipState.detail}
                  </AlertBanner>
                )}

                {ownershipState.kind === "mismatch" && (
                  <AlertBanner
                    tone="danger"
                    className={styles.bannerGap}
                    title={t("petitions.ownershipMismatchTitle", {
                      defaultValue: "Wallet Ownership Mismatch — Signing Blocked",
                    })}
                  >
                    <div>
                      {t("petitions.ownershipMismatchBody", {
                        name: formatZnsDisplay(ownershipState.normalizedName),
                        defaultValue: `Your active wallet does not control the Unified Address currently bound to ${formatZnsDisplay(ownershipState.normalizedName)}. Switch to the wallet that controls this UA to sign.`,
                      })}
                    </div>
                    <div className={styles.verifyMetaLine}>
                      <span className={styles.fieldLabelSmall}>
                        {t("petitions.resolvedUaLabel", { defaultValue: "Resolved ZNS UA:" })}
                      </span>
                      <CopyInline
                        value={ownershipState.resolvedAddress}
                        display={
                          <span className={styles.hashSingleLine}>
                            {Utils.trimToSmall(ownershipState.resolvedAddress, 12)}
                          </span>
                        }
                        label={t("petitions.copyResolvedUa", { defaultValue: "Copy resolved UA" })}
                        mono
                      />
                    </div>
                  </AlertBanner>
                )}

                {ownershipState.kind === "owned" && (
                  <div className={styles.verifiedPanel}>
                    <div className={styles.verifiedHeader}>
                      <span className={styles.verifiedLead}>
                        <Icon icon={CheckCircle2Icon} size="sm" />
                        {t("petitions.ownershipVerified", { defaultValue: "Wallet Ownership Verified" })}
                      </span>
                      <span className={styles.metaDot} aria-hidden="true">
                        ·
                      </span>
                      <span className={styles.znsHandle}>{formatZnsDisplay(ownershipState.normalizedName)}</span>
                      <span className={styles.metaDot} aria-hidden="true">
                        ·
                      </span>
                      <span
                        className={
                          ownershipState.transport === "nym" ? styles.inlineRouteNym : styles.inlineRouteClearnet
                        }
                      >
                        {ownershipState.transport === "nym"
                          ? t("petitions.viaNym", { defaultValue: "Resolved via Nym Mixnet" })
                          : t("petitions.viaClearnet", { defaultValue: "Resolved via Clearnet" })}
                      </span>
                      {zcashMeBadges[ownershipState.normalizedName]?.addressVerified &&
                        zcashMeBadges[ownershipState.normalizedName]?.addressMatches && (
                          <>
                            <span className={styles.metaDot} aria-hidden="true">
                              ·
                            </span>
                            <span className={styles.inlineZcashMe}>
                              <Icon icon={BadgeCheckIcon} size="sm" />
                              {t("petitions.zcashMeVerified", { defaultValue: "Zcash.me Verified" })}
                            </span>
                          </>
                        )}
                    </div>

                    <div className={styles.memoPreview}>
                      <span className={styles.fieldLabelSmall}>
                        {t("petitions.canonicalMemoLabel", { defaultValue: "Canonical Shielded Memo" })}
                      </span>
                      <div className={styles.memoCodeStrip}>
                        <MixnetField variant="obsidian" density="compact" className={styles.memoFieldCanvas} />
                        <div className={styles.memoStripInner}>
                          <CopyInline
                            value={ownershipState.memo}
                            label={t("petitions.copyMemo", { defaultValue: "Copy canonical memo" })}
                            mono
                            note={t("petitions.copiedMemo", { defaultValue: "Signature memo copied" })}
                          />
                        </div>
                      </div>
                      <span className={styles.sigDetailNote}>
                        {t("petitions.sendAmountHint", {
                          amount: PETITION_SIGN_AMOUNT_ZEC,
                          defaultValue: `Shielded send amount: ${PETITION_SIGN_AMOUNT_ZEC} ZEC to the petition Unified Address. Zeno's Send confirmation screen will review and sign the real transaction.`,
                        })}
                      </span>
                    </div>

                    {signError && <AlertBanner tone="danger">{signError}</AlertBanner>}

                    <div className={styles.actionsRow}>
                      <Button
                        variant="primary"
                        icon={SendIcon}
                        busy={signBusy}
                        disabled={readOnly}
                        onClick={() => void handleSignWithShieldedTx()}
                      >
                        {t("petitions.signWithTxButton", { defaultValue: "Sign with Shielded Tx" })}
                      </Button>
                      <Button variant="secondary" icon={Link2Icon} onClick={() => setShowManualTx((v) => !v)}>
                        {t("petitions.recordTxidToggle", { defaultValue: "Record Confirmed Txid" })}
                      </Button>
                    </div>

                    {showManualTx && (
                      <div className={styles.manualTxForm}>
                        {matchingTransfersForVerifiedSigner.length > 0 && (
                          <div>
                            <div className={styles.fieldLabelSmall}>
                              {t("petitions.matchingHistoryHeading", {
                                defaultValue: "Matching shielded transactions in wallet history:",
                              })}
                            </div>
                            <div className={styles.txPickerList}>
                              {matchingTransfersForVerifiedSigner.map((tr) => (
                                <div key={tr.txid} className={styles.txPickerRow}>
                                  <div className={styles.txPickerMeta}>
                                    <span className={styles.monoCode}>{Utils.trimToSmall(tr.txid, 12)}</span>
                                    <span className={styles.sigDetailNote}>
                                      {tr.status} · {tr.confirmations} conf
                                    </span>
                                  </div>
                                  <Button
                                    variant="secondary"
                                    size="small"
                                    busy={signBusy}
                                    onClick={() => void handleRecordConfirmedTxid(tr.txid)}
                                  >
                                    {t("petitions.useThisTxid", { defaultValue: "Record This Txid" })}
                                  </Button>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        <TextField
                          label={t("petitions.txidInputLabel", { defaultValue: "Confirmed transaction ID (64 hex)" })}
                          placeholder="0000... (64-char hex txid)"
                          mono
                          value={manualTxid}
                          onChange={(e) => setManualTxid(e.target.value)}
                          tone={manualTxid.trim() && !isValidTxid(manualTxid) ? "invalid" : "neutral"}
                        />
                        <div className={styles.actionsRow}>
                          <Button
                            variant="secondary"
                            size="small"
                            busy={signBusy}
                            disabled={!isValidTxid(manualTxid)}
                            onClick={() => void handleRecordConfirmedTxid(manualTxid)}
                          >
                            {t("petitions.recordSignatureButton", { defaultValue: "Record Signature" })}
                          </Button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </Card>

              {/* 3. Detected on-chain wallet transfers matching this petition */}
              {unrecordedTransfers.length > 0 && (
                <Card className={styles.panelCard}>
                  <div className={styles.cardHeader}>
                    <div className={styles.cardTitleRow}>
                      <h3 className={styles.cardTitle}>
                        {t("petitions.detectedTransfersHeading", {
                          defaultValue: "Detected Shielded Signatures in Wallet History",
                        })}
                      </h3>
                      <span className={styles.countMeta}>{unrecordedTransfers.length}</span>
                    </div>
                  </div>
                  <div className={styles.txPickerList}>
                    {unrecordedTransfers.map((tr) => {
                      const pendingExisting = findDuplicateSignature(selectedPetition, tr.znsName);
                      const isAttach = Boolean(pendingExisting && pendingExisting.txid === null);
                      return (
                        <div key={`${tr.txid}:${tr.znsName}`} className={styles.txPickerRow}>
                          <div className={styles.txPickerMeta}>
                            <div className={styles.sigIdentity}>
                              <span className={styles.znsHandle}>{formatZnsDisplay(tr.znsName)}</span>
                              <span className={styles.metaDot} aria-hidden="true">
                                ·
                              </span>
                              <span className={styles.monoCode}>{Utils.trimToSmall(tr.txid, 10)}</span>
                            </div>
                            <span className={styles.sigDetailNote}>
                              {tr.memo} ({tr.status}, {tr.confirmations} conf)
                            </span>
                          </div>
                          <Button
                            variant="secondary"
                            size="small"
                            busy={attachBusy}
                            onClick={() =>
                              void handleAttachTxidToSigner(tr.znsName, tr.txid, {
                                attachTxid: isAttach,
                                memo: tr.memo,
                              })
                            }
                          >
                            {isAttach
                              ? t("petitions.attachDetectedButton", { defaultValue: "Attach Confirmed Txid" })
                              : t("petitions.importDetectedButton", { defaultValue: "Record & Verify via Nym" })}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}

              {/* 4. Editorial Verifiable Signature Ledger */}
              <Card className={styles.panelCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitleRow}>
                    <h3 className={styles.cardTitle}>
                      {t("petitions.ledgerHeading", { defaultValue: "Verifiable Signature Ledger" })}
                    </h3>
                  </div>
                  {selectedCounts && (
                    <div className={styles.ledgerCounts}>
                      <span className={styles.countVerifiedText}>
                        {t("petitions.countVerified", {
                          count: selectedCounts.verified,
                          defaultValue: `${selectedCounts.verified} verified`,
                        })}
                      </span>
                      {selectedCounts.pending > 0 && (
                        <>
                          <span className={styles.metaDot} aria-hidden="true">
                            ·
                          </span>
                          <span className={styles.countPendingText}>
                            {t("petitions.countPending", {
                              count: selectedCounts.pending,
                              defaultValue: `${selectedCounts.pending} pending`,
                            })}
                          </span>
                        </>
                      )}
                      {selectedCounts.issues > 0 && (
                        <>
                          <span className={styles.metaDot} aria-hidden="true">
                            ·
                          </span>
                          <span className={styles.countIssueText}>
                            {t("petitions.countIssues", {
                              count: selectedCounts.issues,
                              defaultValue: `${selectedCounts.issues} issue(s)`,
                            })}
                          </span>
                        </>
                      )}
                    </div>
                  )}
                </div>

                {attachError && (
                  <AlertBanner tone="danger" className={styles.bannerGap}>
                    {attachError}
                  </AlertBanner>
                )}

                {selectedPetition.signatures.length === 0 ? (
                  <EmptyState
                    icon={FileSignatureIcon}
                    title={t("petitions.noSignaturesTitle", { defaultValue: "No signatures yet" })}
                  >
                    {t("petitions.noSignaturesBody", {
                      defaultValue: "Verify a ZNS name you control above to prepare a shielded signature transaction.",
                    })}
                  </EmptyState>
                ) : (
                  <div className={styles.ledgerList} role="list">
                    {selectedPetition.signatures.map((sig) => {
                      const normSigner = normalizeZnsName(sig.znsName) ?? sig.znsName;
                      const pill = statusPillInfo(sig.status, t);
                      const zcashMe = zcashMeBadges[normSigner];
                      const verifyEntry = activeVerifySummary?.bySigner[normSigner];
                      const matchedInWallet =
                        verifyEntry?.txMemoMatched === true ||
                        Boolean(
                          sig.txid &&
                            detectedTransfers.some(
                              (tr) => tr.txid.toLowerCase() === sig.txid?.toLowerCase() && tr.znsName === normSigner,
                            ),
                        );
                      const isAttachingThis = attachingSigner === normSigner;
                      const signerMatches = isAttachingThis
                        ? detectedTransfers.filter((tr) => tr.znsName === normSigner)
                        : [];

                      return (
                        <div key={normSigner} className={styles.sigRow} role="listitem">
                          <div className={styles.sigHead}>
                            <div className={styles.sigIdentity}>
                              <span className={styles.sigName}>{formatZnsDisplay(normSigner)}</span>
                              <span className={styles.inlineMetaTag}>ZNS</span>
                              {zcashMe && zcashMe.addressVerified && zcashMe.addressMatches && (
                                <>
                                  <span className={styles.metaDot} aria-hidden="true">
                                    ·
                                  </span>
                                  <span className={styles.inlineZcashMe}>
                                    <Icon icon={BadgeCheckIcon} size="sm" />
                                    {t("petitions.zcashMeVerified", { defaultValue: "Zcash.me Verified" })}
                                  </span>
                                </>
                              )}
                              {zcashMe && zcashMe.address && !zcashMe.addressMatches && (
                                <>
                                  <span className={styles.metaDot} aria-hidden="true">
                                    ·
                                  </span>
                                  <span className={styles.inlineZcashMeWarn}>
                                    <Icon icon={ShieldAlertIcon} size="sm" />
                                    {t("petitions.zcashMeMismatch", { defaultValue: "Zcash.me Address Differs" })}
                                  </span>
                                </>
                              )}
                            </div>
                            <StatusPill tone={pill.tone}>{pill.label}</StatusPill>
                          </div>

                          <div className={styles.sigGrid}>
                            <div className={styles.sigField}>
                              <span className={styles.fieldLabelSmall}>
                                {t("petitions.col.resolvedUa", { defaultValue: "Resolved UA" })}
                              </span>
                              <div className={styles.sigFieldValue}>
                                <span className={styles.copyValueWrap}>
                                  <CopyInline
                                    value={sig.address}
                                    display={
                                      <span className={styles.hashSingleLine}>{Utils.trimToSmall(sig.address, 10)}</span>
                                    }
                                    label={t("petitions.copySignerUa", {
                                      name: formatZnsDisplay(normSigner),
                                      defaultValue: `Copy UA for ${formatZnsDisplay(normSigner)}`,
                                    })}
                                    mono
                                  />
                                </span>
                              </div>
                            </div>

                            <div className={styles.sigField}>
                              <span className={styles.fieldLabelSmall}>
                                {t("petitions.col.txid", { defaultValue: "Shielded Transaction" })}
                              </span>
                              <div className={styles.sigFieldValue}>
                                {sig.txid ? (
                                  <>
                                    <span className={styles.copyValueWrap}>
                                      <CopyInline
                                        value={sig.txid}
                                        display={
                                          <span className={styles.hashSingleLine}>{Utils.trimToSmall(sig.txid, 10)}</span>
                                        }
                                        label={t("petitions.copySignerTxid", {
                                          name: formatZnsDisplay(normSigner),
                                          defaultValue: `Copy txid for ${formatZnsDisplay(normSigner)}`,
                                        })}
                                        mono
                                      />
                                    </span>
                                    {matchedInWallet && (
                                      <span className={styles.inlineMemoVerified}>
                                        {t("petitions.memoInWallet", { defaultValue: "Memo verified in wallet" })}
                                      </span>
                                    )}
                                  </>
                                ) : (
                                  <>
                                    <span className={styles.sigPendingText}>
                                      {t("petitions.awaitingTxid", { defaultValue: "Prepared / Awaiting txid" })}
                                    </span>
                                    <Button
                                      variant="text"
                                      size="small"
                                      onClick={() => {
                                        setAttachingSigner(isAttachingThis ? null : normSigner);
                                        setAttachTxidInput("");
                                        setAttachError(null);
                                      }}
                                    >
                                      {t("petitions.attachTxidAction", { defaultValue: "Attach txid" })}
                                    </Button>
                                    {!readOnly && (
                                      <Button
                                        variant="text"
                                        size="small"
                                        onClick={() => navigateToPrefillSend(selectedPetition, normSigner)}
                                      >
                                        {t("petitions.continueSendButton", { defaultValue: "Continue to Send" })}
                                      </Button>
                                    )}
                                  </>
                                )}
                              </div>
                            </div>

                            <div className={styles.sigField}>
                              <span className={styles.fieldLabelSmall}>
                                {t("petitions.col.timestamp", { defaultValue: "Timestamp" })}
                              </span>
                              <div className={styles.sigFieldValue}>{formatIsoTimestamp(sig.signedAt, language)}</div>
                            </div>

                            <div className={`${styles.sigField} ${styles.sigFieldFull}`}>
                              <span className={styles.fieldLabelSmall}>
                                {t("petitions.col.memo", { defaultValue: "Canonical Memo" })}
                              </span>
                              <code className={styles.sigMemoCode}>{sig.memo}</code>
                            </div>
                          </div>

                          {(verifyEntry?.detail || sig.verificationDetail) && (
                            <div
                              className={
                                sig.status === "mismatch" || sig.status === "revoked"
                                  ? styles.sigDetailError
                                  : styles.sigDetailNote
                              }
                            >
                              {verifyEntry?.detail || sig.verificationDetail}
                            </div>
                          )}

                          {isAttachingThis && (
                            <div className={styles.attachBox}>
                              {signerMatches.length > 0 && (
                                <div className={styles.txPickerList}>
                                  {signerMatches.map((tr) => (
                                    <div key={tr.txid} className={styles.txPickerRow}>
                                      <span className={styles.monoCode}>{Utils.trimToSmall(tr.txid, 12)}</span>
                                      <Button
                                        variant="secondary"
                                        size="small"
                                        busy={attachBusy}
                                        onClick={() =>
                                          void handleAttachTxidToSigner(normSigner, tr.txid, {
                                            attachTxid: true,
                                            memo: tr.memo,
                                            address: sig.address,
                                          })
                                        }
                                      >
                                        {t("petitions.useThisTxid", { defaultValue: "Record This Txid" })}
                                      </Button>
                                    </div>
                                  ))}
                                </div>
                              )}
                              <TextField
                                label={t("petitions.attachTxidLabel", {
                                  defaultValue: "Confirmed txid for this signature",
                                })}
                                placeholder="64-character hex txid"
                                mono
                                value={attachTxidInput}
                                onChange={(e) => setAttachTxidInput(e.target.value)}
                                tone={attachTxidInput.trim() && !isValidTxid(attachTxidInput) ? "invalid" : "neutral"}
                              />
                              <div className={styles.actionsRow}>
                                <Button
                                  variant="primary"
                                  size="small"
                                  busy={attachBusy}
                                  disabled={!isValidTxid(attachTxidInput)}
                                  onClick={() =>
                                    void handleAttachTxidToSigner(normSigner, attachTxidInput, {
                                      attachTxid: true,
                                      memo: sig.memo,
                                      address: sig.address,
                                    })
                                  }
                                >
                                  {t("petitions.saveTxidButton", { defaultValue: "Save Txid" })}
                                </Button>
                                <Button
                                  variant="quiet"
                                  size="small"
                                  onClick={() => {
                                    setAttachingSigner(null);
                                    setAttachTxidInput("");
                                    setAttachError(null);
                                  }}
                                >
                                  {t("cancel", { defaultValue: "Cancel" })}
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>

              {/* 5. Honest Trust Model info box */}
              <Card className={styles.panelCard}>
                <div className={styles.cardHeader}>
                  <div className={styles.cardTitleRow}>
                    <h3 className={styles.cardTitle}>
                      {t("petitions.trustModelHeading", { defaultValue: "Trust Model & Cryptographic Honesty" })}
                    </h3>
                  </div>
                </div>
                <div className={styles.trustGrid}>
                  <div className={styles.trustItem}>
                    <span className={styles.trustItemTitle}>
                      {t("petitions.trustZcashTitle", { defaultValue: "What Zcash Proves On-Chain" })}
                    </span>
                    <p className={styles.trustItemBody}>
                      {t("petitions.trustZcashBody", {
                        defaultValue:
                          "Zcash does not yet support native arbitrary Unified Address message signing. Instead, each confirmed signature embeds the canonical memo ZNS:petition:sign:<petitionId>:<znsName> in a real shielded transaction, proving an immutable on-chain commitment and timestamp.",
                      })}
                    </p>
                  </div>
                  <div className={styles.trustItem}>
                    <span className={styles.trustItemTitle}>
                      {t("petitions.trustZnsTitle", { defaultValue: "What ZNS + Nym Prove" })}
                    </span>
                    <p className={styles.trustItemBody}>
                      {t("petitions.trustZnsBody", {
                        defaultValue:
                          "The ZNS on-chain registry binds each human-readable name to its Unified Address. Re-verifying over Nym Mixnet checks every signer's live ZNS binding without revealing your IP address to resolvers.",
                      })}
                    </p>
                  </div>
                  <div className={styles.trustItem}>
                    <span className={styles.trustItemTitle}>
                      {t("petitions.trustAppTitle", { defaultValue: "What Zeno Checks Locally" })}
                    </span>
                    <p className={styles.trustItemBody}>
                      {t("petitions.trustAppBody", {
                        defaultValue:
                          "Before signing, Zeno checks that your active wallet controls the signer's resolved UA (check_my_address), verifies SHA-256 petitionId integrity, and blocks duplicate signatures across case and .zcash/.zec variants.",
                      })}
                    </p>
                  </div>
                </div>
              </Card>
            </>
          ) : (
            <Card className={styles.panelCard}>
              <EmptyState
                icon={ScrollTextIcon}
                title={t("petitions.selectPromptTitle", { defaultValue: "Select or create a petition" })}
              >
                {t("petitions.selectPromptBody", {
                  defaultValue:
                    "Choose a petition from the list, create a new one, or import a verifiable JSON proof bundle.",
                })}
              </EmptyState>
            </Card>
          )}
        </div>
      </div>

      {/* Create Petition Modal */}
      <Modal
        isOpen={createOpen}
        onClose={() => !createBusy && setCreateOpen(false)}
        dismissible={!createBusy}
        size="wide"
        title={t("petitions.createModalTitle", { defaultValue: "Create ZNS Petition" })}
        footer={
          <>
            <Button variant="quiet" onClick={() => setCreateOpen(false)} disabled={createBusy}>
              {t("cancel", { defaultValue: "Cancel" })}
            </Button>
            <Button variant="primary" type="submit" form="create-petition-form" busy={createBusy} icon={PlusIcon}>
              {t("petitions.createSubmitButton", { defaultValue: "Create Petition" })}
            </Button>
          </>
        }
      >
        <form id="create-petition-form" onSubmit={handleCreatePetition} className={styles.modalForm}>
          {createError && <AlertBanner tone="danger">{createError}</AlertBanner>}

          <TextField
            label={t("petitions.create.titleLabel", { defaultValue: "Petition Title" })}
            placeholder="Support ZIP-XXXX Shielded Naming Standard"
            maxLength={MAX_PETITION_TITLE_LENGTH}
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            required
          />

          <TextArea
            label={t("petitions.create.statementLabel", { defaultValue: "Petition Statement" })}
            placeholder="State the clear proposition that ZNS name holders are signing..."
            maxLength={MAX_PETITION_STATEMENT_LENGTH}
            rows={4}
            value={newStatement}
            onChange={(e) => setNewStatement(e.target.value)}
            required
          />

          <TextField
            label={t("petitions.create.creatorLabel", { defaultValue: "Creator ZNS Name" })}
            placeholder="alice.zcash"
            value={newCreatorZns}
            onChange={(e) => setNewCreatorZns(e.target.value)}
            tone={newCreatorZns.trim() && !newCreatorNormalized ? "invalid" : "neutral"}
            help={
              newCreatorNormalized
                ? t("petitions.create.creatorHelp", {
                    name: `${newCreatorNormalized}.zcash`,
                    defaultValue: `Will be recorded as ${newCreatorNormalized}.zcash`,
                  })
                : undefined
            }
            required
          />

          {walletUaOptions.length > 0 && (
            <Select
              label={t("petitions.create.pickWalletUa", { defaultValue: "Use a Unified Address from this wallet" })}
              options={walletUaOptions}
              value={
                walletUaOptions.some((opt) => opt.value === newPetitionAddress)
                  ? newPetitionAddress
                  : walletUaOptions[0].value
              }
              onChange={(e) => setNewPetitionAddress(e.target.value)}
            />
          )}

          <TextField
            label={t("petitions.create.addressLabel", { defaultValue: "Petition Shielded Unified Address" })}
            placeholder={supportedChain === "test" ? "utest1..." : "u1..."}
            mono
            value={newPetitionAddress}
            onChange={(e) => setNewPetitionAddress(e.target.value)}
            tone={
              newPetitionAddress.trim() && supportedChain && !isValidPetitionAddress(newPetitionAddress, supportedChain)
                ? "invalid"
                : "neutral"
            }
            help={t("petitions.create.addressHelp", {
              defaultValue:
                "Shielded signature transactions (0.0001 ZEC + canonical memo) are sent to this Unified Address.",
            })}
            required
          />
        </form>
      </Modal>

      {/* Export Proof JSON Modal */}
      <Modal
        isOpen={exportOpen}
        onClose={() => setExportOpen(false)}
        size="wide"
        title={t("petitions.exportModalTitle", { defaultValue: "Export Verifiable Petition Proof (JSON)" })}
        footer={
          <>
            <Button variant="quiet" onClick={() => setExportOpen(false)}>
              {t("close", { defaultValue: "Close" })}
            </Button>
            <Button variant="secondary" onClick={handleCopyExportJson}>
              {t("petitions.copyJsonButton", { defaultValue: "Copy JSON" })}
            </Button>
            <Button variant="primary" icon={DownloadIcon} onClick={handleDownloadExportJson}>
              {t("petitions.downloadJsonButton", { defaultValue: "Download .json" })}
            </Button>
          </>
        }
      >
        <div className={styles.modalForm}>
          <p className={styles.subtitle}>
            {t("petitions.exportModalHelp", {
              defaultValue:
                "Share this JSON proof bundle with another Zeno user or reviewer. They can import it and independently re-verify every ZNS name over Nym.",
            })}
          </p>
          <TextArea
            label={t("petitions.exportJsonLabel", { defaultValue: "Proof JSON Bundle" })}
            mono
            readOnly
            className={styles.proofTextarea}
            value={exportedJson}
          />
        </div>
      </Modal>

      {/* Import Proof JSON Modal */}
      <Modal
        isOpen={importOpen}
        onClose={() => !importBusy && setImportOpen(false)}
        dismissible={!importBusy}
        size="wide"
        title={t("petitions.importModalTitle", { defaultValue: "Import Petition Proof JSON" })}
        footer={
          <>
            <Button variant="quiet" onClick={() => setImportOpen(false)} disabled={importBusy}>
              {t("cancel", { defaultValue: "Cancel" })}
            </Button>
            <Button
              variant="primary"
              type="submit"
              form="import-petition-form"
              busy={importBusy}
              icon={UploadIcon}
              disabled={!importText.trim()}
            >
              {t("petitions.importSubmitButton", { defaultValue: "Import & Inspect" })}
            </Button>
          </>
        }
      >
        <form id="import-petition-form" onSubmit={handleImportSubmit} className={styles.modalForm}>
          <p className={styles.subtitle}>
            {t("petitions.importModalHelp", {
              defaultValue:
                "Paste an exported petition proof bundle or load a .json file. SHA-256 petitionId integrity and duplicate ZNS names are verified before importing.",
            })}
          </p>

          {importError && <AlertBanner tone="danger">{importError}</AlertBanner>}

          <div className={styles.actionsRow}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              className={styles.hiddenFileInput}
              onChange={handleImportFileChange}
            />
            <Button
              variant="secondary"
              size="small"
              icon={UploadIcon}
              onClick={() => fileInputRef.current?.click()}
            >
              {t("petitions.loadFileButton", { defaultValue: "Load .json File" })}
            </Button>
          </div>

          <TextArea
            label={t("petitions.importJsonLabel", { defaultValue: "Petition Proof JSON" })}
            placeholder='{"schema":"zns-petition-proof/v1","petition":{...}}'
            mono
            className={styles.proofTextarea}
            value={importText}
            onChange={(e) => {
              setImportText(e.target.value);
              setImportError(null);
            }}
            required
          />
        </form>
      </Modal>
    </Screen>
  );
};

export default Petitions;
