import React, { useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  AtSignIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  InfinityIcon,
  RefreshCwIcon,
  SearchIcon,
  SendIcon,
} from "lucide-react";
import { ContextApp } from "../../context/ContextAppState";
import { ServerChainNameEnum, UnifiedAddressClass } from "../appstate";
import { ipcRenderer } from "../../electronBridge";
import { useI18n } from "../../i18n/i18n";
import routes from "../../constants/routes.json";
import Utils from "../../utils/utils";
import { describeSendRoute } from "../../rpc/components/mixnetPresenter";
import { Modal } from "../ui/Modal";
import Button from "../ui/Button";
import AlertBanner from "../ui/AlertBanner";
import TextField from "../ui/TextField";
import Select, { SelectOption } from "../ui/Select";
import { Checkbox } from "../ui/Choice";
import CopyInline from "../ui/CopyInline";
import { DetailList, DetailRow } from "../ui/DetailList";
import Icon from "../ui/Icon";
import MixnetField from "../ui/MixnetField";
import styles from "./ZnsRegisterModal.module.css";

/** Canonical ZNS name pattern: 1–62 lowercase ASCII alphanumeric characters. */
export const ZNS_CANONICAL_NAME_RE = /^[a-z0-9]{1,62}$/;
const ACCESS_CODE_RE = /^\d{6}$/;
const ZATS_PER_ZEC = 100_000_000;
const CHECK_DEBOUNCE_MS = 450;

export type ZnsPrivacyTransport = "nym" | "clearnet";

export type ZnsClaimTerm = { years: number } | "forever";

export type TermChoiceId = "1y" | "2y" | "5y" | "forever";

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

export type ZnsAvailabilityResult =
  | {
      ok: true;
      name: string;
      available: boolean;
      currentOwner?: string;
      expiresAt?: string;
      annualUsd: number;
      foreverUsd: number;
      treasuryAddress: string;
      network: "mainnet" | "testnet";
      transport: ZnsPrivacyTransport;
      cached?: boolean;
      checkedAt: number;
    }
  | {
      ok: false;
      reason: "invalid-name" | "unsupported-chain" | "mixnet-not-ready" | "mixnet-error" | "network";
      transport: ZnsPrivacyTransport;
      detail?: string;
    };

export type ZnsBuildClaimResult =
  | {
      ok: true;
      memo: string;
      treasuryAddress: string;
      normalizedName: string;
      termField: string;
      network: "mainnet" | "testnet";
      annualUsd: number;
      foreverUsd: number;
      termUsd: number;
      estimatedZats?: number;
      estimatedZec?: string;
      zip321Uri: string;
    }
  | {
      ok: false;
      reason:
        | "invalid-name"
        | "invalid-address"
        | "chain-mismatch"
        | "invalid-term"
        | "invalid-access-code"
        | "unsupported-chain"
        | "memo-too-long";
      detail?: string;
    };

export type ZnsRegisterModalProps = {
  onClose: () => void;
  renameWallet: (id: number, alias: string) => Promise<void>;
  isOpen?: boolean;
  initialName?: string;
};

type StepId = 1 | 2 | 3 | 4;

/** Live normalization: trim, lowercase, and strip one trailing `.zcash` or `.zec` suffix. */
export function normalizeZnsNameInput(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\.(?:zcash|zec)$/i, "");
}

/** True when a normalized bare name matches canonical ZNS `[a-z0-9]{1,62}`. */
export function isValidCanonicalZnsName(name: string): boolean {
  return ZNS_CANONICAL_NAME_RE.test(name);
}

/** Converts a UI term choice into the protocol `ZnsClaimTerm` value. */
export function termChoiceToClaimTerm(choice: TermChoiceId): ZnsClaimTerm {
  switch (choice) {
    case "1y":
      return { years: 1 };
    case "2y":
      return { years: 2 };
    case "5y":
      return { years: 5 };
    case "forever":
      return "forever";
  }
}

/** Exact USD price for a selected term given the ZNS annual and forever tiers. */
export function termUsdPrice(choice: TermChoiceId, annualUsd: number, foreverUsd: number): number {
  switch (choice) {
    case "1y":
      return annualUsd;
    case "2y":
      return annualUsd * 2;
    case "5y":
      return annualUsd * 5;
    case "forever":
      return foreverUsd;
  }
}

/**
 * Display-only ZEC estimate from USD using Zingo's live ZEC/USD rate.
 * Rounds up to the next zatoshi (matching ZNS SDK `quoteZats`) so quoted
 * estimates never undercut the protocol tier.
 */
export function estimateZecForUsd(usd: number, zecPriceUsd: number): { zats: number; zec: string } | null {
  if (!Number.isFinite(usd) || usd <= 0 || !Number.isFinite(zecPriceUsd) || zecPriceUsd <= 0) {
    return null;
  }
  const zats = Math.ceil((usd / zecPriceUsd) * ZATS_PER_ZEC);
  const zec = Utils.maxPrecisionTrimmed(zats / ZATS_PER_ZEC);
  return { zats, zec };
}

/** Formats an ISO/string expiry date concisely for display. */
export function formatExpiry(iso?: string): string | null {
  if (!iso) return null;
  const trimmed = iso.trim();
  if (!trimmed) return null;
  if (trimmed.toLowerCase() === "forever" || trimmed.toLowerCase() === "never") {
    return "Forever";
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return trimmed;
  return parsed.toISOString().slice(0, 10);
}

function poolSummary(ua: UnifiedAddressClass): string {
  const pools: string[] = [];
  if (ua.has_orchard) pools.push("Orchard");
  if (ua.has_sapling) pools.push("Sapling");
  if (ua.has_transparent) pools.push("Transparent");
  return pools.join(" + ");
}

const TERM_CHOICES: readonly { id: TermChoiceId; labelKey: string; defaultLabel: string; highlight?: boolean }[] = [
  { id: "1y", labelKey: "znsRegister.term-1y", defaultLabel: "1 Year" },
  { id: "2y", labelKey: "znsRegister.term-2y", defaultLabel: "2 Years" },
  { id: "5y", labelKey: "znsRegister.term-5y", defaultLabel: "5 Years" },
  { id: "forever", labelKey: "znsRegister.term-forever", defaultLabel: "Forever", highlight: true },
];

/**
 * In-app ZNS Name Registration & Wallet Naming wizard.
 *
 * Guides the user through:
 *  1. Live normalization & Nym-routed availability check (`zns:check-availability`)
 *  2. Term & protocol USD/ZEC tier selection (with Testnet/Mainnet clarity)
 *  3. Wallet Unified Address selection + optional wallet rename toggle
 *  4. Canonical claim memo preparation (`zns:build-claim`) & handoff to Zingo's real `/send` screen
 */
const ZnsRegisterModal = ({ onClose, renameWallet, isOpen = true, initialName = "" }: ZnsRegisterModalProps) => {
  const { currentWallet, addressesUnified, addressBook, info, zecPrice, mixnetView, readOnly } = useContext(ContextApp);
  const { t } = useI18n();
  const navigate = useNavigate();
  const nameHelpId = useId();

  const [step, setStep] = useState<StepId>(1);
  const [rawName, setRawName] = useState<string>(initialName);
  const [checking, setChecking] = useState<boolean>(false);
  const [availability, setAvailability] = useState<ZnsAvailabilityResult | null>(null);
  const [termChoice, setTermChoice] = useState<TermChoiceId>("1y");

  const defaultUa = useMemo(() => {
    const primary = addressesUnified.find((a) => a.address_index === 0) ?? addressesUnified[0];
    return primary?.encoded_address ?? "";
  }, [addressesUnified]);

  const [selectedUa, setSelectedUa] = useState<string>(defaultUa);
  const [setAsWalletName, setSetAsWalletName] = useState<boolean>(false);
  const [showAccessCode, setShowAccessCode] = useState<boolean>(false);
  const [accessCode, setAccessCode] = useState<string>("");

  const [building, setBuilding] = useState<boolean>(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [claim, setClaim] = useState<Extract<ZnsBuildClaimResult, { ok: true }> | null>(null);
  const [continuing, setContinuing] = useState<boolean>(false);
  const [continueError, setContinueError] = useState<string | null>(null);

  const mountedRef = useRef<boolean>(true);
  const checkSeqRef = useRef<number>(0);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  useEffect(() => {
    if (!selectedUa && defaultUa) {
      setSelectedUa(defaultUa);
    }
  }, [selectedUa, defaultUa]);

  const chain: ServerChainNameEnum = currentWallet?.chain_name ?? info.chainName ?? ServerChainNameEnum.mainChainName;
  const isUnsupportedChain = chain === ServerChainNameEnum.regtestChainName;
  const isTestnet = chain === ServerChainNameEnum.testChainName;
  const currencySymbol = info.currencyName || (isTestnet ? "TAZ" : "ZEC");
  const networkLabel = isTestnet ? t("settings.value-chainname-test") : t("settings.value-chainname-main");

  const normalizedName = useMemo(() => normalizeZnsNameInput(rawName), [rawName]);
  const hasTyped = rawName.trim().length > 0;
  const isValidName = isValidCanonicalZnsName(normalizedName);
  const canCheck = !isUnsupportedChain && isValidName && !checking;

  const trimmedAccessCode = accessCode.trim();
  const accessCodeInvalid = trimmedAccessCode.length > 0 && !ACCESS_CODE_RE.test(trimmedAccessCode);

  const runAvailabilityCheck = useCallback(
    async (bareName: string, fresh: boolean) => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
      if (!isValidCanonicalZnsName(bareName) || isUnsupportedChain) return;

      const seq = ++checkSeqRef.current;
      setChecking(true);
      try {
        const res = (await ipcRenderer.invoke("zns:check-availability", bareName, chain, {
          fresh,
        })) as ZnsAvailabilityResult | undefined;
        if (!mountedRef.current || seq !== checkSeqRef.current) return;
        if (res && typeof res === "object" && "ok" in res) {
          setAvailability(res);
        } else {
          setAvailability({
            ok: false,
            reason: "network",
            transport: mixnetView.statusKey === "mixnet.status.off" ? "clearnet" : "nym",
            detail: "Empty response from ZNS resolver",
          });
        }
      } catch (err) {
        if (!mountedRef.current || seq !== checkSeqRef.current) return;
        setAvailability({
          ok: false,
          reason: "network",
          transport: mixnetView.statusKey === "mixnet.status.off" ? "clearnet" : "nym",
          detail: err instanceof Error ? err.message : String(err),
        });
      } finally {
        if (mountedRef.current && seq === checkSeqRef.current) {
          setChecking(false);
        }
      }
    },
    [chain, isUnsupportedChain, mixnetView.statusKey],
  );

  // Debounced auto-check once when the user pauses on a valid name that has not been checked yet.
  useEffect(() => {
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    if (!isOpen || step !== 1 || isUnsupportedChain || !isValidName || checking || availability !== null) {
      return;
    }

    debounceRef.current = setTimeout(() => {
      runAvailabilityCheck(normalizedName, false);
    }, CHECK_DEBOUNCE_MS);

    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        debounceRef.current = null;
      }
    };
  }, [isOpen, step, isUnsupportedChain, isValidName, checking, availability, normalizedName, runAvailabilityCheck]);

  const handleNameChange = (value: string) => {
    setRawName(value);
    // Invalidate any prior availability or prepared claim whenever the normalized name changes.
    if (normalizeZnsNameInput(value) !== normalizedName) {
      checkSeqRef.current += 1;
      setChecking(false);
      setAvailability(null);
      setClaim(null);
      setBuildError(null);
    }
  };

  const contactLabelByAddress = useMemo(() => {
    const map = new Map<string, string>();
    for (const entry of addressBook) {
      if (entry.address && entry.label) map.set(entry.address, entry.label);
    }
    return map;
  }, [addressBook]);

  const uaOptions: SelectOption[] = useMemo(
    () =>
      addressesUnified.map((ua, idx) => {
        const contactName = contactLabelByAddress.get(ua.encoded_address);
        const baseName =
          contactName ??
          t("znsRegister.ua-fallback-name", {
            n: ua.address_index + 1,
            defaultValue: `Unified Address #${ua.address_index + 1}`,
          });
        const defaultTag =
          idx === 0 || ua.address_index === 0 ? ` (${t("znsRegister.ua-default-tag", { defaultValue: "Default" })})` : "";
        const pools = poolSummary(ua);
        const poolPart = pools ? ` · ${pools}` : "";
        return {
          value: ua.encoded_address,
          label: `${baseName}${defaultTag}${poolPart} — ${Utils.trimToSmall(ua.encoded_address, 8)}`,
        };
      }),
    [addressesUnified, contactLabelByAddress, t],
  );

  const availableInfo = availability?.ok && availability.available ? availability : null;

  const activeTransportMeta = useMemo(() => {
    if (availability && "transport" in availability) {
      return availability.transport === "nym"
        ? {
            dotClass: styles.statusDotNym,
            label: t("znsRegister.badge-nym", { defaultValue: "Nym Mixnet" }),
          }
        : {
            dotClass: styles.statusDotMuted,
            label: t("znsRegister.badge-clearnet", { defaultValue: "Clearnet" }),
          };
    }
    if (mixnetView.statusKey === "mixnet.status.ready") {
      return {
        dotClass: styles.statusDotNym,
        label: t("znsRegister.badge-nym", { defaultValue: "Nym Mixnet" }),
      };
    }
    if (mixnetView.statusKey === "mixnet.status.off") {
      return {
        dotClass: styles.statusDotMuted,
        label: t("znsRegister.badge-clearnet", { defaultValue: "Clearnet" }),
      };
    }
    return {
      dotClass: styles.statusDotWarn,
      label: t("znsRegister.badge-nym-connecting", { defaultValue: "Nym Connecting" }),
    };
  }, [availability, mixnetView.statusKey, t]);

  const handlePrepareClaim = async () => {
    if (!availableInfo || !selectedUa || accessCodeInvalid) return;
    setBuilding(true);
    setBuildError(null);
    setContinueError(null);
    try {
      const payload: {
        name: string;
        ua: string;
        term: ZnsClaimTerm;
        chain: string;
        accessCode?: string;
        zecPriceUsd?: number;
      } = {
        name: availableInfo.name,
        ua: selectedUa,
        term: termChoiceToClaimTerm(termChoice),
        chain,
      };
      if (trimmedAccessCode) payload.accessCode = trimmedAccessCode;
      if (zecPrice > 0) payload.zecPriceUsd = zecPrice;

      const res = (await ipcRenderer.invoke("zns:build-claim", payload)) as ZnsBuildClaimResult | undefined;
      if (!mountedRef.current) return;
      if (res?.ok) {
        setClaim(res);
        setStep(4);
      } else {
        setBuildError(res?.detail || res?.reason || "Failed to construct ZNS claim memo.");
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setBuildError(err instanceof Error ? err.message : String(err));
    } finally {
      if (mountedRef.current) setBuilding(false);
    }
  };

  const handleContinueToSend = async () => {
    if (!claim || readOnly || continuing) return;
    setContinuing(true);
    setContinueError(null);
    const fullAlias = `${claim.normalizedName}.zcash`;

    try {
      if (setAsWalletName && currentWallet?.id) {
        await renameWallet(currentWallet.id, fullAlias);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setContinuing(false);
      setContinueError(
        t("znsRegister.rename-error", {
          detail: err instanceof Error ? err.message : String(err),
          defaultValue: `Could not rename wallet: ${err instanceof Error ? err.message : String(err)}`,
        }),
      );
      return;
    }

    const fallbackEstimate = estimateZecForUsd(claim.termUsd, zecPrice);
    const amountForSend = claim.estimatedZec ?? fallbackEstimate?.zec;

    const prefillSend: PrefillSendState = {
      to: claim.treasuryAddress,
      ...(amountForSend ? { amount: amountForSend } : {}),
      memo: claim.memo,
      label: `ZNS Mint (${fullAlias})`,
      message: t("znsRegister.prefill-message", {
        name: fullAlias,
        term: claim.termField,
        defaultValue: `Register ${fullAlias} (${claim.termField}) via ZNS Mint`,
      }),
      kind: "zns-claim",
      znsName: fullAlias,
    };

    onClose();
    navigate(routes.SEND, { state: { prefillSend } });
  };

  const stepDefs: readonly { id: StepId; label: string }[] = [
    { id: 1, label: t("znsRegister.step-name", { defaultValue: "Name" }) },
    { id: 2, label: t("znsRegister.step-term", { defaultValue: "Term" }) },
    { id: 3, label: t("znsRegister.step-address", { defaultValue: "Address" }) },
    { id: 4, label: t("znsRegister.step-review", { defaultValue: "Review" }) },
  ];

  const termLabelFor = (choice: TermChoiceId) => {
    const def = TERM_CHOICES.find((c) => c.id === choice);
    return def ? t(def.labelKey, { defaultValue: def.defaultLabel }) : choice;
  };

  const reviewEstimateZec = useMemo(() => {
    if (!claim) return null;
    if (claim.estimatedZec) return claim.estimatedZec;
    return estimateZecForUsd(claim.termUsd, zecPrice)?.zec ?? null;
  }, [claim, zecPrice]);

  const nameHelpText =
    hasTyped && !isValidName
      ? t("znsRegister.name-invalid", {
          defaultValue:
            "Use 1–62 lowercase letters and numbers (a–z, 0–9). Optional .zcash or .zec suffix is stripped automatically.",
        })
      : hasTyped && isValidName && rawName.trim() !== normalizedName
        ? t("znsRegister.name-normalized", {
            name: normalizedName,
            defaultValue: `Canonical name: ${normalizedName}.zcash`,
          })
        : t("znsRegister.name-help", {
            defaultValue: "1–62 letters or numbers. Suffixes .zcash and .zec refer to the same registration.",
          });

  const footer = (() => {
    if (step === 1) {
      return (
        <>
          <Button variant="quiet" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button variant="primary" icon={ArrowRightIcon} disabled={!availableInfo} onClick={() => setStep(2)}>
            {t("znsRegister.next-term", { defaultValue: "Next: Choose Term" })}
          </Button>
        </>
      );
    }
    if (step === 2) {
      return (
        <>
          <Button variant="quiet" icon={ArrowLeftIcon} onClick={() => setStep(1)}>
            {t("znsRegister.back", { defaultValue: "Back" })}
          </Button>
          <Button variant="primary" icon={ArrowRightIcon} onClick={() => setStep(3)}>
            {t("znsRegister.next-address", { defaultValue: "Next: Target Address" })}
          </Button>
        </>
      );
    }
    if (step === 3) {
      return (
        <>
          <Button variant="quiet" icon={ArrowLeftIcon} onClick={() => setStep(2)}>
            {t("znsRegister.back", { defaultValue: "Back" })}
          </Button>
          <Button
            variant="primary"
            icon={ArrowRightIcon}
            busy={building}
            disabled={!selectedUa || accessCodeInvalid || !availableInfo}
            onClick={handlePrepareClaim}
          >
            {t("znsRegister.prepare-claim", { defaultValue: "Review Claim" })}
          </Button>
        </>
      );
    }
    return (
      <>
        <Button variant="quiet" icon={ArrowLeftIcon} disabled={continuing} onClick={() => setStep(3)}>
          {t("znsRegister.back", { defaultValue: "Back" })}
        </Button>
        <Button
          variant="primary"
          icon={SendIcon}
          busy={continuing}
          disabled={!claim || readOnly}
          onClick={handleContinueToSend}
        >
          {t("znsRegister.continue-to-send", { defaultValue: "Continue to Send" })}
        </Button>
      </>
    );
  })();

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="wide"
      title={t("znsRegister.title", { defaultValue: "Claim Zcash Name" })}
      dismissible={!continuing}
      footer={footer}
    >
      <div className={styles.contextMeta}>
        <span className={styles.contextBrand}>
          <Icon icon={AtSignIcon} size="sm" />
          <span>ZNS</span>
        </span>
        {!isUnsupportedChain && (
          <>
            <span className={styles.contextSep} aria-hidden="true">
              ·
            </span>
            <span className={isTestnet ? styles.contextNetworkTest : styles.contextNetwork}>{networkLabel}</span>
          </>
        )}
        <span className={styles.contextSep} aria-hidden="true">
          ·
        </span>
        <span className={`${styles.contextTransport} zeno-status-inline`}>
          <span className={`${styles.statusDot} ${activeTransportMeta.dotClass}`} aria-hidden="true" />
          <span>{activeTransportMeta.label}</span>
        </span>
      </div>

      <ol className={styles.stepper} aria-label={t("znsRegister.steps-label", { defaultValue: "Registration steps" })}>
        {stepDefs.map((s) => {
          const done = s.id < step;
          const active = s.id === step;
          const clickable = done && !continuing;
          return (
            <li key={s.id} className={styles.stepItem}>
              <button
                type="button"
                className={[
                  styles.stepButton,
                  active && styles.stepActive,
                  done && styles.stepDone,
                  clickable && styles.stepClickable,
                ]
                  .filter(Boolean)
                  .join(" ")}
                disabled={!clickable}
                aria-current={active ? "step" : undefined}
                onClick={() => clickable && setStep(s.id)}
              >
                <span className={styles.stepNum} aria-hidden="true">
                  {done ? <Icon icon={CheckIcon} size="sm" /> : s.id}
                </span>
                <span>{s.label}</span>
              </button>
            </li>
          );
        })}
      </ol>

      {isUnsupportedChain && (
        <AlertBanner
          tone="warning"
          title={t("znsRegister.unsupported-chain-title", { defaultValue: "ZNS is unavailable on this network" })}
        >
          {t("znsRegister.unsupported-chain-body", {
            defaultValue: "Zcash Name Service registration is supported on Mainnet and Testnet only.",
          })}
        </AlertBanner>
      )}

      {step === 1 && (
        <div className={styles.section}>
          <p className={styles.intro}>
            {t("znsRegister.step1-intro", {
              defaultValue: "Search for a Zcash Name (ZNS) to bind to one of your wallet's Unified Addresses.",
            })}
          </p>

          <div className={styles.searchBlock}>
            <div className={styles.searchRow}>
              <div className={styles.searchField}>
                <TextField
                  label={t("znsRegister.name-label", { defaultValue: "Desired Zcash Name" })}
                  placeholder={t("znsRegister.name-placeholder", { defaultValue: "alice or alice.zcash" })}
                  value={rawName}
                  disabled={isUnsupportedChain}
                  autoFocus
                  tone={hasTyped && !isValidName ? "invalid" : "neutral"}
                  aria-describedby={nameHelpId}
                  trailing={<span className={styles.suffixHint}>.zcash</span>}
                  onChange={(e) => handleNameChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && canCheck) {
                      e.preventDefault();
                      runAvailabilityCheck(normalizedName, true);
                    }
                  }}
                />
              </div>
              <Button
                variant="secondary"
                icon={SearchIcon}
                busy={checking}
                disabled={!canCheck}
                onClick={() => runAvailabilityCheck(normalizedName, true)}
              >
                {t("znsRegister.check-button", { defaultValue: "Check availability" })}
              </Button>
            </div>
            <p id={nameHelpId} className={`${styles.searchHelp} ${hasTyped && !isValidName ? styles.searchHelpInvalid : ""}`}>
              {nameHelpText}
            </p>
          </div>

          {availability?.ok && availability.available && (
            <div className={`${styles.resultCard} ${styles.resultAvailable}`} role="status">
              <div className={styles.resultHead}>
                <span className={styles.resultName}>{availability.name}.zcash</span>
                <div className={styles.resultMetaRow}>
                  <span className={`zeno-status-inline zeno-status-accent ${styles.statusAvailable}`}>
                    <Icon icon={CheckIcon} size="sm" />
                    <span>{t("znsRegister.status-available", { defaultValue: "Available" })}</span>
                  </span>
                  <span className={styles.contextSep} aria-hidden="true">
                    ·
                  </span>
                  <span className={`zeno-status-inline ${styles.routeInline}`}>
                    <span
                      className={`${styles.statusDot} ${availability.transport === "nym" ? styles.statusDotNym : styles.statusDotMuted}`}
                      aria-hidden="true"
                    />
                    <span>
                      {availability.transport === "nym"
                        ? t("znsRegister.route-checked-nym", { defaultValue: "Checked via Nym Mixnet" })
                        : t("znsRegister.route-checked-clearnet", { defaultValue: "Checked via Clearnet" })}
                    </span>
                  </span>
                </div>
              </div>
              <p className={styles.resultSub}>
                {t("znsRegister.available-headline", {
                  name: availability.name,
                  defaultValue: `${availability.name}.zcash is available`,
                })}{" "}
                ·{" "}
                {t("znsRegister.available-pricing", {
                  annual: availability.annualUsd.toLocaleString(),
                  forever: availability.foreverUsd.toLocaleString(),
                  defaultValue: `From $${availability.annualUsd.toLocaleString()}/year · $${availability.foreverUsd.toLocaleString()} forever`,
                })}
              </p>
            </div>
          )}

          {availability?.ok && !availability.available && (
            <div className={`${styles.resultCard} ${styles.resultTaken}`} role="status">
              <div className={styles.resultHead}>
                <span className={styles.resultName}>{availability.name}.zcash</span>
                <div className={styles.resultMetaRow}>
                  <span className={`zeno-status-inline zeno-status-warning ${styles.statusTaken}`}>
                    <span className={`${styles.statusDot} ${styles.statusDotWarn}`} aria-hidden="true" />
                    <span>{t("znsRegister.status-taken", { defaultValue: "Taken" })}</span>
                  </span>
                  <span className={styles.contextSep} aria-hidden="true">
                    ·
                  </span>
                  <span className={`zeno-status-inline ${styles.routeInline}`}>
                    <span
                      className={`${styles.statusDot} ${availability.transport === "nym" ? styles.statusDotNym : styles.statusDotMuted}`}
                      aria-hidden="true"
                    />
                    <span>
                      {availability.transport === "nym"
                        ? t("znsRegister.route-checked-nym", { defaultValue: "Checked via Nym Mixnet" })
                        : t("znsRegister.route-checked-clearnet", { defaultValue: "Checked via Clearnet" })}
                    </span>
                  </span>
                </div>
              </div>
              <p className={styles.resultSub}>
                {t("znsRegister.taken-headline", {
                  name: availability.name,
                  defaultValue: `${availability.name}.zcash is already registered`,
                })}
                {formatExpiry(availability.expiresAt)
                  ? ` · ${t("znsRegister.taken-expires", {
                      date: formatExpiry(availability.expiresAt),
                      defaultValue: `Expires ${formatExpiry(availability.expiresAt)}`,
                    })}`
                  : ""}
              </p>
              {availability.currentOwner && (
                <div className={styles.ownerRow}>
                  <span>{t("znsRegister.taken-owner", { defaultValue: "Current owner" })}</span>
                  <CopyInline
                    value={availability.currentOwner}
                    display={Utils.trimToSmall(availability.currentOwner, 10)}
                    mono
                    label={t("znsRegister.copy-owner", { defaultValue: "Copy current owner address" })}
                    note={t("znsRegister.copied-address", { defaultValue: "Address copied to clipboard" })}
                  />
                </div>
              )}
            </div>
          )}

          {availability && !availability.ok && availability.reason === "mixnet-not-ready" && (
            <AlertBanner
              tone="warning"
              title={t("znsRegister.error-mixnet-wait-title", { defaultValue: "Waiting for Nym Mixnet" })}
              action={
                <Button
                  variant="quiet"
                  size="small"
                  icon={RefreshCwIcon}
                  onClick={() => runAvailabilityCheck(normalizedName, true)}
                >
                  {t("znsRegister.retry", { defaultValue: "Retry" })}
                </Button>
              }
            >
              {availability.detail ||
                t("znsRegister.error-mixnet-wait-body", {
                  defaultValue:
                    "Zingo is waiting for Nym Mixnet to finish connecting so your lookup does not expose your IP address.",
                })}
            </AlertBanner>
          )}

          {availability && !availability.ok && availability.reason === "mixnet-error" && (
            <AlertBanner
              tone="danger"
              title={t("znsRegister.error-mixnet-title", { defaultValue: "Nym Mixnet lookup failed" })}
              action={
                <Button
                  variant="quiet"
                  size="small"
                  icon={RefreshCwIcon}
                  onClick={() => runAvailabilityCheck(normalizedName, true)}
                >
                  {t("znsRegister.retry", { defaultValue: "Retry" })}
                </Button>
              }
            >
              {availability.detail ||
                t("znsRegister.error-mixnet-body", {
                  defaultValue: "Could not reach the ZNS resolver through the Nym Mixnet. Try again in a moment.",
                })}
            </AlertBanner>
          )}

          {availability &&
            !availability.ok &&
            availability.reason !== "mixnet-not-ready" &&
            availability.reason !== "mixnet-error" && (
              <AlertBanner
                tone={availability.reason === "unsupported-chain" ? "warning" : "danger"}
                title={
                  availability.reason === "unsupported-chain"
                    ? t("znsRegister.unsupported-chain-title", { defaultValue: "ZNS is unavailable on this network" })
                    : t("znsRegister.error-network-title", { defaultValue: "ZNS lookup failed" })
                }
                action={
                  availability.reason !== "unsupported-chain" ? (
                    <Button
                      variant="quiet"
                      size="small"
                      icon={RefreshCwIcon}
                      onClick={() => runAvailabilityCheck(normalizedName, true)}
                    >
                      {t("znsRegister.retry", { defaultValue: "Retry" })}
                    </Button>
                  ) : undefined
                }
              >
                {availability.detail ||
                  t("znsRegister.error-network-body", {
                    defaultValue: "Could not reach the ZNS resolver. Check your connection and try again.",
                  })}
              </AlertBanner>
            )}
        </div>
      )}

      {step === 2 && availableInfo && (
        <div className={styles.section}>
          <div className={styles.termSummary}>
            <span className={styles.resultName}>{availableInfo.name}.zcash</span>
            <div className={styles.termSummaryMeta}>
              <span>
                {t("znsRegister.tier-chars", {
                  count: availableInfo.name.length,
                  defaultValue: `${availableInfo.name.length}-character tier`,
                })}
              </span>
              <span className={styles.contextSep} aria-hidden="true">
                ·
              </span>
              <span className={isTestnet ? styles.contextNetworkTest : styles.contextNetwork}>{networkLabel}</span>
            </div>
          </div>

          <p className={styles.intro}>
            {t("znsRegister.step2-intro", {
              name: availableInfo.name,
              defaultValue: `Choose how long to register ${availableInfo.name}.zcash. Shorter names carry higher protocol tiers.`,
            })}
          </p>

          <div
            className={styles.termGrid}
            role="radiogroup"
            aria-label={t("znsRegister.term-group-label", { defaultValue: "Registration term" })}
          >
            {TERM_CHOICES.map((opt) => {
              const usd = termUsdPrice(opt.id, availableInfo.annualUsd, availableInfo.foreverUsd);
              const est = estimateZecForUsd(usd, zecPrice);
              const selected = termChoice === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`${styles.termCard} ${selected ? styles.termCardSelected : ""}`}
                  onClick={() => {
                    setTermChoice(opt.id);
                    setClaim(null);
                  }}
                >
                  <div className={styles.termCardTop}>
                    <span className={styles.termTitle}>
                      {opt.id === "forever" && <Icon icon={InfinityIcon} size="sm" />}
                      {t(opt.labelKey, { defaultValue: opt.defaultLabel })}
                    </span>
                    {opt.highlight && (
                      <span className={styles.termBestTag}>
                        {t("znsRegister.term-best-value", { defaultValue: "Best value" })}
                      </span>
                    )}
                  </div>
                  <span className={styles.termUsd}>${usd.toLocaleString()} USD</span>
                  <span className={styles.termZec}>
                    {est
                      ? t("znsRegister.est-zec", {
                          amount: est.zec,
                          currency: currencySymbol,
                          defaultValue: `≈ ${est.zec} ${currencySymbol}`,
                        })
                      : t("znsRegister.est-unavailable", {
                          currency: currencySymbol,
                          defaultValue: `Live ${currencySymbol} estimate unavailable`,
                        })}
                  </span>
                </button>
              );
            })}
          </div>

          <p className={styles.priceMeta}>
            {zecPrice > 0
              ? t("znsRegister.rate-line", {
                  currency: currencySymbol,
                  price: zecPrice.toFixed(2),
                  defaultValue: `Estimated using live Zingo price: 1 ${currencySymbol} ≈ $${zecPrice.toFixed(2)} USD`,
                })
              : t("znsRegister.rate-unavailable", {
                  currency: currencySymbol,
                  defaultValue: `Live ZEC price is currently unavailable. You can verify the exact ${currencySymbol} amount on the Send screen.`,
                })}
          </p>

          {isTestnet ? (
            <AlertBanner
              tone="warning"
              title={t("znsRegister.pricing-note-title", { defaultValue: "Pricing note" })}
            >
              {t("znsRegister.pricing-note-body", {
                currency: currencySymbol,
                defaultValue: `USD tiers are fixed by the ZNS protocol. Estimated ${currencySymbol} is for reference only — the ZNS Mint calculates the authoritative ${currencySymbol} amount on-chain at payment time.`,
              })}{" "}
              {t("znsRegister.testnet-notice", {
                currency: currencySymbol,
                defaultValue: `Testnet (${currencySymbol}) registration applies only to the Zcash Testnet ZNS registry.`,
              })}
            </AlertBanner>
          ) : (
            <div className={styles.noticeCard} role="status">
              <div className={styles.noticeTitle}>
                {t("znsRegister.pricing-note-title", { defaultValue: "Pricing note" })}
              </div>
              <span>
                {t("znsRegister.pricing-note-body", {
                  currency: currencySymbol,
                  defaultValue: `USD tiers are fixed by the ZNS protocol. Estimated ${currencySymbol} is for reference only — the ZNS Mint calculates the authoritative ${currencySymbol} amount on-chain at payment time.`,
                })}
              </span>
            </div>
          )}
        </div>
      )}

      {step === 3 && availableInfo && (
        <div className={styles.section}>
          <p className={styles.intro}>
            {t("znsRegister.step3-intro", {
              name: availableInfo.name,
              defaultValue: `Choose which Unified Address from this wallet ${availableInfo.name}.zcash should point to.`,
            })}
          </p>

          {uaOptions.length > 0 ? (
            <>
              <Select
                label={t("znsRegister.ua-label", { defaultValue: "Target Unified Address" })}
                options={uaOptions}
                value={selectedUa}
                onChange={(e) => {
                  setSelectedUa(e.target.value);
                  setClaim(null);
                  setBuildError(null);
                }}
              />
              {selectedUa && (
                <div className={styles.addressPreview}>
                  <span>{t("znsRegister.ua-selected", { defaultValue: "Selected address" })}</span>
                  <CopyInline
                    value={selectedUa}
                    display={Utils.trimToSmall(selectedUa, 12)}
                    mono
                    label={t("znsRegister.copy-ua", { defaultValue: "Copy target Unified Address" })}
                    note={t("znsRegister.copied-address", { defaultValue: "Address copied to clipboard" })}
                  />
                </div>
              )}
            </>
          ) : (
            <AlertBanner
              tone="warning"
              title={t("znsRegister.no-ua-title", { defaultValue: "No Unified Address available" })}
            >
              {t("znsRegister.no-ua-body", {
                defaultValue: "Wait for this wallet to generate a Unified Address before registering a ZNS name.",
              })}
            </AlertBanner>
          )}

          {currentWallet?.id && (
            <div className={styles.renameBox}>
              <Checkbox
                checked={setAsWalletName}
                onChange={(e) => setSetAsWalletName(e.target.checked)}
                label={t("znsRegister.rename-toggle", {
                  name: availableInfo.name,
                  defaultValue: `Set ${availableInfo.name}.zcash as this wallet's name`,
                })}
              />
              <p className={styles.renameHint}>
                {t("znsRegister.rename-hint", {
                  current: currentWallet.alias,
                  next: `${availableInfo.name}.zcash`,
                  defaultValue: `Current name: "${currentWallet.alias}" → "${availableInfo.name}.zcash". Updates your local wallet label without restarting.`,
                })}
              </p>
            </div>
          )}

          <div className={styles.accessDisclosure}>
            <button
              type="button"
              className={styles.disclosureToggle}
              aria-expanded={showAccessCode}
              onClick={() => setShowAccessCode((prev) => !prev)}
            >
              <Icon icon={showAccessCode ? ChevronUpIcon : ChevronDownIcon} size="sm" />
              {t("znsRegister.access-code-toggle", {
                defaultValue: "Have a 6-digit access code for a protected name?",
              })}
            </button>
            {showAccessCode && (
              <TextField
                label={t("znsRegister.access-code-label", { defaultValue: "Protected name access code (optional)" })}
                placeholder={t("znsRegister.access-code-placeholder", { defaultValue: "123456" })}
                value={accessCode}
                mono
                maxLength={6}
                tone={accessCodeInvalid ? "invalid" : "neutral"}
                help={
                  accessCodeInvalid
                    ? t("znsRegister.access-code-invalid", {
                        defaultValue: "Access code must be exactly 6 digits.",
                      })
                    : undefined
                }
                onChange={(e) => {
                  setAccessCode(e.target.value);
                  setClaim(null);
                  setBuildError(null);
                }}
              />
            )}
          </div>

          {buildError && (
            <AlertBanner
              tone="danger"
              title={t("znsRegister.build-error-title", { defaultValue: "Could not prepare claim memo" })}
            >
              {buildError}
            </AlertBanner>
          )}
        </div>
      )}

      {step === 4 && claim && (
        <div className={styles.reviewSection}>
          <p className={styles.reviewIntro}>
            {t("znsRegister.step4-intro", {
              defaultValue: "Review your canonical ZNS claim memo and treasury destination before continuing to Send.",
            })}
          </p>

          <DetailList>
            <DetailRow
              label={t("znsRegister.review-name", { defaultValue: "Zcash Name" })}
              value={
                <span className={styles.reviewValue}>
                  <span className={styles.reviewName}>{claim.normalizedName}.zcash</span>
                  <span className={styles.contextSep} aria-hidden="true">
                    ·
                  </span>
                  <span className={claim.network === "testnet" ? styles.contextNetworkTest : styles.contextNetwork}>
                    {networkLabel}
                  </span>
                </span>
              }
            />
            <DetailRow
              label={t("znsRegister.review-term", { defaultValue: "Term & USD Tier" })}
              value={
                <span className={styles.reviewFigure}>
                  {termLabelFor(termChoice)} ({claim.termField}) · ${claim.termUsd.toLocaleString()} USD
                </span>
              }
            />
            <DetailRow
              label={t("znsRegister.review-estimate", { defaultValue: "Estimated Amount" })}
              value={
                reviewEstimateZec ? (
                  <span className={styles.reviewFigure}>
                    ≈ {reviewEstimateZec} {currencySymbol}
                  </span>
                ) : (
                  t("znsRegister.review-estimate-unavailable", {
                    defaultValue: "Enter current rate on Send screen",
                  })
                )
              }
            />
            <DetailRow
              label={t("znsRegister.review-target-ua", { defaultValue: "Bound Unified Address" })}
              value={
                <CopyInline
                  value={selectedUa}
                  display={Utils.trimToSmall(selectedUa, 12)}
                  mono
                  label={t("znsRegister.copy-ua", { defaultValue: "Copy target Unified Address" })}
                  note={t("znsRegister.copied-address", { defaultValue: "Address copied to clipboard" })}
                />
              }
            />
            <DetailRow
              label={t("znsRegister.review-treasury", { defaultValue: "ZNS Mint Treasury" })}
              value={
                <CopyInline
                  value={claim.treasuryAddress}
                  display={Utils.trimToSmall(claim.treasuryAddress, 12)}
                  mono
                  label={t("znsRegister.copy-treasury", { defaultValue: "Copy ZNS Mint treasury address" })}
                  note={t("znsRegister.copied-address", { defaultValue: "Address copied to clipboard" })}
                />
              }
            />
            {setAsWalletName && currentWallet?.id && (
              <DetailRow
                label={t("znsRegister.review-wallet-name", { defaultValue: "Wallet Name" })}
                value={t("znsRegister.review-wallet-rename", {
                  name: claim.normalizedName,
                  defaultValue: `Will rename to ${claim.normalizedName}.zcash`,
                })}
              />
            )}
            <DetailRow
              label={t("znsRegister.review-memo", { defaultValue: "Canonical Shielded Memo" })}
              stack
              value={
                <div className={`${styles.memoBox} zeno-glass-obsidian`}>
                  <MixnetField variant="obsidian" density="compact" className={styles.memoFieldCanvas} />
                  <code className={styles.memoCode}>{claim.memo}</code>
                  <div className={styles.memoActions}>
                    <CopyInline
                      value={claim.memo}
                      display={t("znsRegister.copy-memo", { defaultValue: "Copy claim memo" })}
                      label={t("znsRegister.copy-memo", { defaultValue: "Copy claim memo" })}
                      note={t("znsRegister.copied-memo", { defaultValue: "Claim memo copied to clipboard" })}
                    />
                  </div>
                </div>
              }
            />
          </DetailList>

          {readOnly ? (
            <AlertBanner tone="warning" title={t("znsRegister.readonly-title", { defaultValue: "View-only wallet" })}>
              {t("znsRegister.readonly-body", {
                defaultValue:
                  "View-only wallets cannot send funds. Copy the treasury address and memo above or switch to a spending wallet.",
              })}
            </AlertBanner>
          ) : (
            <div className={styles.noticeCard} role="status">
              <div className={styles.noticeTitle}>
                {t("znsRegister.send-info-title", { defaultValue: "Real shielded Zcash payment" })}
              </div>
              <span>
                {t("znsRegister.send-info-body", {
                  defaultValue:
                    "Continuing opens Zingo's Send screen pre-filled with the treasury address and memo so you can inspect fees and confirm a real shielded transaction.",
                })}
              </span>
              <p className={styles.routeNote}>{describeSendRoute(mixnetView)}</p>
            </div>
          )}

          {continueError && <AlertBanner tone="danger">{continueError}</AlertBanner>}
        </div>
      )}
    </Modal>
  );
};

export default ZnsRegisterModal;
