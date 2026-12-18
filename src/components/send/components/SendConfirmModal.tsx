import React, { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import styles from "./SendConfirmModal.module.css";
import {
  SendPageStateClass,
  InfoClass,
  TotalBalanceClass,
  AddressKindEnum,
  AddressBookEntryClass,
  ToAddrClass,
  ServerChainNameEnum,
} from "../../appstate";
import Utils from "../../../utils/utils";
import { useCopy } from "../../common/useCopy";
import { isSameZnsAlias, isZnsAlias, resolveZnsAlias } from "../../../utils/zns";
import {
  evaluateRecipientVerification,
  extractZcashMeUsername,
  fetchZcashMeAvatar,
  getCachedZcashMeLookup,
  isSafeHttpsUrl,
  isSlashHandle,
  lookupZcashMeProfile,
  zcashMeProfileUrl,
  type VerificationVerdict,
  type ZcashMeLink,
  type ZcashMeProfile,
} from "../../../utils/zcashMe";
import routes from "../../../constants/routes.json";
import getSendManyJSON from "./getSendManyJSON";
import SendManyJsonType from "./SendManyJSONType";
import { native, shell } from "../../../electronBridge";
import { znsContactFor, type ZnsCheckType } from "../recheckZnsContacts";
import { ContextApp } from "../../../context/ContextAppState";
import {
  BadgeCheckIcon,
  CheckIcon,
  CopyIcon,
  GlobeIcon,
  MailIcon,
  MapPinIcon,
  RefreshCwIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SquareArrowOutUpRightIcon,
  TriangleAlertIcon,
} from "lucide-react";
import Icon from "../../ui/Icon";
import IconButton from "../../ui/IconButton";
import Button from "../../ui/Button";
import Avatar, { type AvatarTone } from "../../ui/Avatar";
import { StatusInline, type Tone } from "../../ui/Badge";
import { Checkbox } from "../../ui/Choice";
import { DetailList, DetailRow } from "../../ui/DetailList";
import { Modal } from "../../ui/Modal";
import { ProgressRing, StepIndicator, type StepState } from "../../ui/Progress";
import { useI18n } from "../../../i18n/i18n";
import {
  MIN_CONFIRMATIONS,
  STEPS,
  SendStage,
  SendStep,
  SendView,
  expiredInPool,
  failedSince,
  followTxids,
  nowSeconds,
  sendStage,
} from "../sendProgress";

const PRIVACY_RANK: { [level: string]: number } = { Private: 0, "Amount Revealed": 1, Deshielded: 2 };
const BARE_ZNS_RE = /^[a-z0-9]{1,62}$/;

/**
 * The privacy of the transaction as a whole: the weakest of its outputs. One
 * deshielded recipient makes the transaction deshielded, whatever the others
 * receive, and a verdict that could not be reached ("-") outranks them all.
 */
export const worstPrivacyLevel = (levels: string[]): string => {
  if (levels.length === 0) {
    return "-";
  }
  return levels.reduce((worst: string, level: string) =>
    (PRIVACY_RANK[level] ?? 3) > (PRIVACY_RANK[worst] ?? 3) ? level : worst,
  );
};

/** A privacy level as the badge that says it, or none for a verdict not reached. */
const PRIVACY_LOOK: { [level: string]: { key: string; tone: Tone } } = {
  Private: { key: "send.private", tone: "accent" },
  "Amount Revealed": { key: "send.amountrevealed", tone: "warning" },
  Deshielded: { key: "send.deshielded", tone: "transparent" },
};

/**
 * How long Creating is told before Through NYM. The wallet creates and sends
 * in one call, so this switch is the only step a clock decides.
 */
const BUILD_MS: number = 2200;

/** The four steps listed while a send runs; the fifth, Sent, is the view that ends it. */
const LISTED: readonly SendStep[] = STEPS.slice(0, 4);

type Phase =
  | { kind: "review" }
  | { kind: "sending"; since: number }
  | { kind: "created"; txids: string[] }
  | { kind: "failed"; stage: SendStage; since: number; error: string };

/** What was sent, kept once the form is cleared: how much, to whom, and by which route. */
type Sent = { total: number; who: string; count: number; nymOn: boolean };

/** Context carried over when a send was pre-filled by ZNS Registration or Petitions. */
export type PrefillSendContext = {
  kind?: "zns-claim" | "zns-petition";
  label?: string;
  petitionId?: string;
  znsName?: string;
  returnTo?: string;
};

type RecipientVerificationEntry = {
  loading: boolean;
  handle: string;
  username: string;
  payingAddress: string;
  verdict?: VerificationVerdict;
};

type SendConfirmModalProps = {
  sendPageState: SendPageStateClass;
  totalBalance: TotalBalanceClass;
  info: InfoClass;
  sendTransaction: (sendJson: SendManyJsonType[]) => Promise<string>;
  clearToAddrs: () => void;
  closeModal: () => void;
  modalIsOpen: boolean;
  sendFee: number;
  currencyName: string;
  znsChecks?: { [id: number]: ZnsCheckType };
  /** ZNS names a recipient was reached by that nobody holds any more: nothing can be sent. */
  goneNames?: string[];
  /** Optional workflow context when navigated from ZNS registration or Petitions. */
  prefillContext?: PrefillSendContext | null;
};

const SendConfirmModal: React.FC<SendConfirmModalProps> = ({
  sendPageState,
  totalBalance,
  info,
  sendTransaction,
  clearToAddrs,
  closeModal,
  modalIsOpen,
  sendFee,
  znsChecks = {},
  goneNames = [],
  prefillContext = null,
}) => {
  const navigate = useNavigate();
  const { t } = useI18n();
  const context = useContext(ContextApp);
  const {
    currentWallet,
    addressBook,
    valueTransfers,
    mixnetView,
    blockExplorerMainnetTransaction,
    blockExplorerTestnetTransaction,
    blockExplorerMainnetTransactionCustom,
    blockExplorerTestnetTransactionCustom,
    fiat,
  } = context;

  const recipients: ToAddrClass[] = sendPageState.toaddrs;
  const currency: string = info.currencyName;
  const [privacyLevels, setPrivacyLevels] = useState<string[]>([]);
  const [phase, setPhase] = useState<Phase>({ kind: "review" });
  const [sent, setSent] = useState<Sent>({ total: 0, who: "", count: 1, nymOn: true });
  const [creating, setCreating] = useState<boolean>(true);
  /** The last step the send was seen at, which tells where it expired. */
  const [reached, setReached] = useState<SendStep>("nym");
  /** Per-recipient Zcash.me identity verification results. */
  const [verifications, setVerifications] = useState<Record<number, RecipientVerificationEntry>>({});
  /** Explicit user acknowledgment required whenever a ZNS vs Zcash.me mismatch is detected. */
  const [mismatchAck, setMismatchAck] = useState<Record<number, boolean>>({});
  const [verifyNonce, setVerifyNonce] = useState<number>(0);

  // Every opening starts at the review, with mismatch acknowledgments reset.
  useEffect(() => {
    if (modalIsOpen) {
      setPhase({ kind: "review" });
      setCreating(true);
      setReached("nym");
      setMismatchAck({});
      setVerifyNonce(0);
    }
  }, [modalIsOpen]);

  // Summed in zatoshis so a batch of decimal amounts adds up exactly.
  const recipientsTotal: number =
    recipients.reduce((sum: number, toaddr: ToAddrClass) => sum + Math.round(Number(toaddr.amount) * 10 ** 8), 0) /
    10 ** 8;
  const sendingTotal: number = recipientsTotal + sendFee;

  const currentChainName = currentWallet?.chain_name ?? ServerChainNameEnum.mainChainName;

  // Recipients that carry a ZNS alias, slash handle, or ZNS-linked contact can
  // be cross-checked against Zcash.me before signing.
  const verifiableTargets = useMemo(
    () =>
      recipients
        .map((toaddr: ToAddrClass) => {
          const contactAlias = znsContactFor(toaddr, addressBook ?? [], currentChainName)?.znsAlias ?? "";
          const handle = (toaddr.znsAlias || contactAlias).trim();
          const username = handle ? extractZcashMeUsername(handle) : null;
          if (!handle || !username) return null;
          return { id: toaddr.id, handle, username, payingAddress: toaddr.to };
        })
        .filter(
          (item): item is { id: number; handle: string; username: string; payingAddress: string } => item !== null,
        ),
    [recipients, addressBook, currentChainName],
  );

  const targetsKey = useMemo(
    () => JSON.stringify(verifiableTargets.map((item) => [item.id, item.handle, item.payingAddress])),
    [verifiableTargets],
  );

  // Run Zcash.me verification whenever the review modal opens (or the user retries).
  useEffect(() => {
    if (!modalIsOpen || goneNames.length > 0 || verifiableTargets.length === 0) {
      setVerifications({});
      return;
    }

    const fresh = verifyNonce > 0;
    const seeded: Record<number, RecipientVerificationEntry> = {};
    for (const target of verifiableTargets) {
      const slash = isSlashHandle(target.handle);
      const cached = !fresh && !slash ? getCachedZcashMeLookup(target.handle) : null;
      seeded[target.id] = {
        loading: !cached,
        handle: target.handle,
        username: target.username,
        payingAddress: target.payingAddress,
        verdict: cached ? evaluateRecipientVerification(cached, target.payingAddress) : undefined,
      };
    }
    setVerifications(seeded);
    setMismatchAck({});

    let cancelled = false;
    (async () => {
      const entries = await Promise.all(
        verifiableTargets.map(async (target) => {
          const slash = isSlashHandle(target.handle);
          const canCheckZns =
            slash &&
            BARE_ZNS_RE.test(target.username) &&
            (currentChainName === ServerChainNameEnum.mainChainName ||
              currentChainName === ServerChainNameEnum.testChainName);

          const [lookupRes, znsRes] = await Promise.all([
            lookupZcashMeProfile(target.handle, { fresh }),
            canCheckZns
              ? resolveZnsAlias(`${target.username}.zcash`, currentChainName, { fresh }).catch(() => null)
              : Promise.resolve(null),
          ]);

          const compareZnsAddress = slash ? (znsRes && znsRes.ok ? znsRes.address : null) : target.payingAddress;
          const verdict = evaluateRecipientVerification(lookupRes, compareZnsAddress);
          return [
            target.id,
            {
              loading: false,
              handle: target.handle,
              username: target.username,
              payingAddress: target.payingAddress,
              verdict,
            } as RecipientVerificationEntry,
          ] as const;
        }),
      );
      if (cancelled) return;
      const next: Record<number, RecipientVerificationEntry> = {};
      for (const [id, entry] of entries) {
        next[id] = entry;
      }
      setVerifications(next);
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalIsOpen, goneNames.length, targetsKey, currentChainName, verifyNonce]);

  // `totalOut` is what the whole transaction spends, every recipient plus the
  // fee. The pool it is drawn from is decided by that total, not by this one
  // recipient's amount: two small payments that each fit in Orchard can still
  // need Sapling together, and that changes what each of them reveals.
  const getPrivacyLevel = useCallback(
    async (toaddr: ToAddrClass, totalOut: number) => {
      if (!toaddr.to) {
        return "-";
      }

      let from: "orchard" | "orchard+sapling" | "sapling" | "" = "";
      // Orchard and Ironwood are one shielded pool (Ironwood is Orchard at
      // NU6.3); after migration the funds sit in Ironwood, so both count as the
      // orchard-equivalent private source and the privacy verdicts below stay
      // the same.
      const confirmedShielded = totalBalance.confirmedOrchardBalance + totalBalance.confirmedIronwoodBalance;
      if (totalOut <= confirmedShielded) {
        from = "orchard";
      } else if (confirmedShielded > 0 && totalOut <= confirmedShielded + totalBalance.confirmedSaplingBalance) {
        from = "orchard+sapling";
      } else if (totalOut <= totalBalance.confirmedSaplingBalance) {
        from = "sapling";
      }

      if (from === "") {
        return "-";
      }

      let resultJSON;
      try {
        const result: string = await native.parse_address(toaddr.to);
        if (!result) {
          return "-";
        }

        try {
          resultJSON = JSON.parse(result);
        } catch (error) {
          console.error("parse-address", error);
          return "-";
        }
      } catch (error) {
        console.error(`Critical Error parse address ${error}`);
        return "-";
      }

      const currChain = currentChainName;

      if (
        !(
          resultJSON &&
          resultJSON.status &&
          resultJSON.status === "success" &&
          resultJSON.chain_name &&
          resultJSON.chain_name === currChain
        )
      ) {
        return "-";
      }

      if (resultJSON.status !== "success") {
        return "-";
      }

      // Private -> orchard to orchard (UA with orchard receiver)
      if (
        from === "orchard" &&
        resultJSON.address_kind === AddressKindEnum.unified &&
        resultJSON.receivers_available?.includes("orchard")
      ) {
        return "Private";
      }

      // Private -> sapling to sapling (ZA or UA with sapling receiver and NO orchard receiver)
      if (
        from === "sapling" &&
        (resultJSON.address_kind === AddressKindEnum.sapling ||
          (resultJSON.address_kind === AddressKindEnum.unified &&
            resultJSON.receivers_available?.includes("sapling") &&
            !resultJSON.receivers_available?.includes("orchard")))
      ) {
        return "Private";
      }

      // Amount Revealed -> orchard to sapling (ZA or UA with sapling receiver)
      if (
        from === "orchard" &&
        (resultJSON.address_kind === AddressKindEnum.sapling ||
          (resultJSON.address_kind === AddressKindEnum.unified && resultJSON.receivers_available?.includes("sapling")))
      ) {
        return "Amount Revealed";
      }

      // Amount Revealed -> sapling to orchard (UA with orchard receiver)
      if (
        from === "sapling" &&
        resultJSON.address_kind === AddressKindEnum.unified &&
        resultJSON.receivers_available?.includes("orchard")
      ) {
        return "Amount Revealed";
      }

      // Amount Revealed -> sapling+orchard to orchard or sapling (UA with orchard receiver or ZA or
      // UA with sapling receiver)
      if (
        from === "orchard+sapling" &&
        (resultJSON.address_kind === AddressKindEnum.sapling ||
          (resultJSON.address_kind === AddressKindEnum.unified &&
            (resultJSON.receivers_available?.includes("orchard") ||
              resultJSON.receivers_available?.includes("sapling"))))
      ) {
        return "Amount Revealed";
      }

      // Deshielded -> orchard or sapling or orchard+sapling to transparent
      if (
        (from === "orchard" || from === "sapling" || from === "orchard+sapling") &&
        (resultJSON.address_kind === AddressKindEnum.transparent || resultJSON.address_kind === AddressKindEnum.tex)
      ) {
        return "Deshielded";
      }

      // whatever else
      return "-";
    },
    [
      totalBalance.confirmedOrchardBalance,
      totalBalance.confirmedIronwoodBalance,
      totalBalance.confirmedSaplingBalance,
      currentChainName,
    ],
  );

  useEffect(() => {
    let cancelled: boolean = false;
    (async () => {
      const levels: string[] = await Promise.all(
        recipients.map((toaddr: ToAddrClass) => getPrivacyLevel(toaddr, sendingTotal)),
      );
      if (!cancelled) {
        setPrivacyLevels(levels);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [getPrivacyLevel, sendingTotal, recipients]);

  // Creating, then on its way: the wallet answers only once both are over.
  useEffect(() => {
    if (phase.kind !== "sending" || !creating) return;
    const timer = setTimeout(() => setCreating(false), BUILD_MS);
    return () => clearTimeout(timer);
  }, [phase.kind, creating]);

  const view: SendView | null =
    phase.kind === "created"
      ? followTxids(phase.txids, valueTransfers)
      : phase.kind === "failed"
        ? failedSince(phase.stage, phase.since, valueTransfers)
        : phase.kind === "sending"
          ? { kind: "progress", step: creating ? "build" : "nym", confirmations: 0, rows: [] }
          : null;
  const progressStep: SendStep | undefined = view?.kind === "progress" ? view.step : undefined;
  useEffect(() => {
    if (progressStep) setReached(progressStep);
  }, [progressStep]);

  /** The name a recipient is filed under, or the name it was reached through. */
  const nameOf = (toaddr: ToAddrClass): string | undefined =>
    addressBook?.find(
      (entry: AddressBookEntryClass) =>
        entry.address === toaddr.to ||
        (!!toaddr.znsAlias && isSameZnsAlias(entry.znsAlias ?? entry.address, toaddr.znsAlias)),
    )?.label || toaddr.znsAlias;

  const nymOn: boolean = mixnetView.statusKey !== "mixnet.status.off";
  const zec = (amount: number): string => `${Utils.maxPrecisionTrimmed(amount)} ${currency}`;
  const fiatOf = (amount: number): string =>
    currency === "ZEC" && fiat.price > 0 && amount > 0 ? Utils.getZecToFiatString(fiat, amount) : "";

  const anyMismatch: boolean = recipients.some(
    (r: ToAddrClass) => verifications[r.id]?.verdict?.status === "address-mismatch",
  );

  // Security guardrail: Confirm is disabled whenever ANY recipient has an
  // unacknowledged ZNS vs Zcash.me address mismatch.
  const hasUnacknowledgedMismatch: boolean = recipients.some(
    (r: ToAddrClass) => verifications[r.id]?.verdict?.status === "address-mismatch" && !mismatchAck[r.id],
  );

  // The device lock is asked by the main process when the transaction is
  // signed, not here. The send runs once: a failure is shown, never retried.
  const confirmSend = async () => {
    if (hasUnacknowledgedMismatch) return;
    const sendJson: SendManyJsonType[] = getSendManyJSON(sendPageState);
    const first: ToAddrClass = recipients[0];
    setSent({
      total: recipientsTotal,
      who:
        recipients.length > 1
          ? t("sendscreen.recipients-many", { n: recipients.length })
          : nameOf(first) || Utils.trimToSmall(first.to, 8),
      count: recipients.length,
      nymOn,
    });
    const since: number = nowSeconds();
    setCreating(true);
    setPhase({ kind: "sending", since });
    try {
      const result: string = await sendTransaction(sendJson);
      const txids: string[] = (result ?? "")
        .split(",")
        .map((id: string) => id.trim())
        .filter(Boolean);
      if (txids.length === 0) {
        setPhase({ kind: "failed", stage: "create", since, error: "" });
        return;
      }
      setPhase({ kind: "created", txids });
      clearToAddrs();
    } catch (err) {
      const error: string = err instanceof Error ? err.message : `${err}`;
      setPhase({ kind: "failed", stage: sendStage(error), since, error });
    }
  };

  const toHistory = () => {
    closeModal();
    navigate(routes.HISTORY);
  };

  const toReturnRoute = (txids: string[]) => {
    if (!prefillContext?.returnTo) return;
    closeModal();
    const state =
      prefillContext.kind === "zns-petition"
        ? {
            signedPetition: {
              petitionId: prefillContext.petitionId,
              znsName: prefillContext.znsName,
              txid: txids[0] ?? null,
            },
          }
        : undefined;
    navigate(prefillContext.returnTo, state ? { state } : undefined);
  };

  const openTxid = (txid: string) =>
    Utils.openTxid(
      txid,
      currentWallet?.chain_name,
      currentWallet?.chain_name === ServerChainNameEnum.mainChainName
        ? blockExplorerMainnetTransaction
        : blockExplorerTestnetTransaction,
      currentWallet?.chain_name === ServerChainNameEnum.mainChainName
        ? blockExplorerMainnetTransactionCustom
        : blockExplorerTestnetTransactionCustom,
    );
  const canExplore: boolean = currentWallet?.chain_name !== ServerChainNameEnum.regtestChainName;

  const stepLabel = (step: SendStep, confirmations: number): string =>
    step === "build"
      ? t("send.step-build")
      : step === "nym"
        ? sent.nymOn
          ? t("send.step-nym")
          : t("sendscreen.step-server")
        : step === "pool"
          ? t("send.step-pool")
          : step === "conf"
            ? t("send.step-conf", { n: Math.max(1, confirmations), of: MIN_CONFIRMATIONS })
            : t("send.sent-title");

  // ---------- The views ----------

  let title: string | undefined;
  let body: React.ReactNode;
  let footer: React.ReactNode;
  let dismissible: boolean = true;
  const hasVerificationCards: boolean = view === null && goneNames.length === 0 && verifiableTargets.length > 0;

  if (view === null && goneNames.length > 0) {
    body = (
      <div className={styles.state}>
        <span className={`${styles.stateIcon} ${styles.stateDanger}`}>
          <Icon icon={TriangleAlertIcon} size="lg" />
        </span>
        <div className={styles.stateTitle}>{t("sendscreen.gone-title")}</div>
        <div className={styles.stateText}>{t("send.zns-gone", { name: goneNames.join(", ") })}</div>
        <div className={styles.dangerNote}>{t("sendscreen.gone-note")}</div>
      </div>
    );
    footer = (
      <Button variant="primary" onClick={closeModal}>
        {t("sendscreen.back-to-send")}
      </Button>
    );
  } else if (view === null) {
    title = t("send.confirm-title");
    const single: boolean = recipients.length === 1;
    const anyChanged: boolean = recipients.some((r: ToAddrClass) => znsChecks[r.id]?.kind === "changed");
    // A ZNS name looked up again that still points where it did leaves no check.
    const anyRechecked: boolean = recipients.some(
      (r: ToAddrClass) => !!r.znsAlias && isZnsAlias(r.znsAlias) && !znsChecks[r.id],
    );
    const worst: string = privacyLevels.length === recipients.length ? worstPrivacyLevel(privacyLevels) : "…";
    const heroFiat: string = fiatOf(recipientsTotal);
    body = (
      <div className={`${styles.reviewStack} ${anyMismatch ? styles.reviewCompact : ""}`}>
        <div className={styles.hero}>
          <div className={styles.heroAmount}>
            {Utils.maxPrecisionTrimmed(recipientsTotal)}
            <small>{currency}</small>
          </div>
          <div className={styles.heroSub}>
            {heroFiat && `≈ ${heroFiat} · `}
            {single ? t("sendscreen.to-one") : t("sendscreen.to-many", { n: recipients.length })}
          </div>
        </div>

        <div className={styles.recipients}>
          {recipients.map((toaddr: ToAddrClass, index: number) => (
            <RecipientSummary
              key={toaddr.id}
              toaddr={toaddr}
              index={index}
              name={nameOf(toaddr)}
              privacyLevel={single ? undefined : (privacyLevels[index] ?? "…")}
              currency={currency}
              fiat={fiatOf(toaddr.amount)}
              znsCheck={znsChecks[toaddr.id]}
            />
          ))}
        </div>

        <div className={styles.summaryDetails}>
          <DetailList>
            <DetailRow label={t("send.confirm-privacy-level")} value={<PrivacyBadge level={worst} />} />
            <DetailRow
              label={t("send.network-fee")}
              value={
                <>
                  {zec(sendFee)}
                  {!!fiatOf(sendFee) && <span className={styles.valueSub}>{fiatOf(sendFee)}</span>}
                </>
              }
            />
            <DetailRow
              label={t("sendscreen.route")}
              value={
                <span className={mixnetView.statusKey === "mixnet.status.ready" ? styles.routeNym : undefined}>
                  {mixnetView.statusKey === "mixnet.status.ready"
                    ? t("sendscreen.route-nym")
                    : mixnetView.statusKey === "mixnet.status.off"
                      ? t("sendscreen.route-direct")
                      : t("sendscreen.route-wait")}
                </span>
              }
            />
            <DetailRow
              label={<span className={styles.totalLabel}>{t("send.total")}</span>}
              value={zec(sendingTotal)}
            />
          </DetailList>
        </div>

        {anyRechecked && <div className={styles.infoNote}>{t("sendscreen.zns-rechecked")}</div>}

        {verifiableTargets.length > 0 && (
          <div className={styles.verifyList}>
            {verifiableTargets.map((target) => {
              const entry = verifications[target.id] ?? {
                loading: true,
                handle: target.handle,
                username: target.username,
                payingAddress: target.payingAddress,
              };
              return (
                <RecipientVerificationCard
                  key={target.id}
                  entry={entry}
                  acknowledged={Boolean(mismatchAck[target.id])}
                  onAcknowledgeChange={(checked) =>
                    setMismatchAck((prev) => ({ ...prev, [target.id]: checked }))
                  }
                  onRetry={() => setVerifyNonce((n) => n + 1)}
                />
              );
            })}
          </div>
        )}
      </div>
    );
    footer = (
      <>
        <Button variant="quiet" onClick={closeModal}>
          {t("cancel")}
        </Button>
        <Button variant={nymOn ? "nym" : "primary"} disabled={hasUnacknowledgedMismatch} onClick={confirmSend}>
          {anyChanged ? t("send.confirm-nym-new") : t("sendscreen.confirm-send")}
        </Button>
      </>
    );
  } else if (view.kind === "progress" && view.step !== "done") {
    const at: number = LISTED.indexOf(view.step);
    const states = (i: number): StepState => (i < at ? "done" : i === at ? "now" : "todo");
    const txids: string[] = phase.kind === "created" ? phase.txids : view.rows.map((r) => r.txid);
    // Until the wallet answers there is nothing to leave to: the send runs.
    dismissible = txids.length > 0;
    body = (
      <div className={styles.state}>
        <span className={`${styles.stateIcon} ${styles.stateSyncing}`}>
          <ProgressRing label={stepLabel(view.step, view.confirmations)} size={24} tone="syncing" />
        </span>
        <div className={styles.stateTitle}>{stepLabel(view.step, view.confirmations)}</div>
        <div className={styles.stateSub}>
          {t("sendscreen.step-of", { n: at + 1, of: LISTED.length })} · {t("sendscreen.up-to-three")}
        </div>
        <div className={styles.steps}>
          <StepIndicator
            steps={LISTED.map((step: SendStep, i: number) => ({
              label: stepLabel(step, step === view.step ? view.confirmations : 1),
              state: states(i),
            }))}
          />
        </div>
        {at < LISTED.indexOf("pool") ? (
          <div className={styles.stateSub}>{t("sendscreen.keep-open")}</div>
        ) : (
          <TxidList txids={txids} onOpen={canExplore ? openTxid : undefined} />
        )}
      </div>
    );
    footer = dismissible && (
      <>
        <Button variant="quiet" onClick={closeModal}>
          {t("sendscreen.done")}
        </Button>
        {prefillContext?.returnTo && (
          <Button variant="secondary" onClick={() => toReturnRoute(txids)}>
            {prefillContext.kind === "zns-petition"
              ? t("zcashme.return-petitions", { defaultValue: "Return to Petitions" })
              : t("zcashme.return-back", { defaultValue: "Return" })}
          </Button>
        )}
        <Button variant="primary" onClick={toHistory}>
          {t("sendscreen.view-in-history")}
        </Button>
      </>
    );
  } else if (view.kind === "progress") {
    const txids: string[] = view.rows.map((r) => r.txid);
    body = (
      <div className={styles.state}>
        <span className={`${styles.stateIcon} ${styles.stateAccent}`}>
          <Icon icon={CheckIcon} size="lg" />
        </span>
        <div className={styles.stateTitle}>
          {txids.length > 1 ? t("sendscreen.sent-many", { n: txids.length }) : t("sendscreen.sent-one")}
        </div>
        <div className={styles.stateText}>{t("sendscreen.sent-to", { amount: zec(sent.total), who: sent.who })}</div>
        <TxidList
          txids={txids}
          onOpen={canExplore ? openTxid : undefined}
          status={<StatusInline tone="accent">{t("history.confirmed")}</StatusInline>}
        />
      </div>
    );
    footer = (
      <>
        <Button variant="quiet" onClick={closeModal}>
          {t("sendscreen.done")}
        </Button>
        {prefillContext?.returnTo && (
          <Button variant="secondary" onClick={() => toReturnRoute(txids)}>
            {prefillContext.kind === "zns-petition"
              ? t("zcashme.return-petitions", { defaultValue: "Return to Petitions" })
              : t("zcashme.return-back", { defaultValue: "Return" })}
          </Button>
        )}
        <Button variant="primary" onClick={toHistory}>
          {t("sendscreen.view-in-history")}
        </Button>
      </>
    );
  } else {
    const pair: boolean = view.rows.length > 1 || sent.count > 1;
    const two = (key: string): string => (pair ? `${key}-two` : key);
    const failTitle: string = view.partial
      ? t(`send.fail-${view.stage}-title-2`)
      : view.stage === "expired" && pair
        ? t("send.fail-expired-title-two")
        : t(`send.fail-${view.stage}-title`);
    // Through NYM, or straight to the server: the words name the route taken.
    const failBodyKey: string =
      view.stage === "expired"
        ? expiredInPool(reached)
          ? "send.fail-expired-pool-body"
          : sent.nymOn
            ? "send.fail-expired-nym-body"
            : "sendscreen.fail-expired-server-body"
        : view.stage === "send" && !sent.nymOn
          ? "sendscreen.fail-send-server-body"
          : `send.fail-${view.stage}-body`;
    const failBody: string = view.partial
      ? t("send.fail-partial-body", { currency })
      : t(two(failBodyKey), { currency });
    const error: string = phase.kind === "failed" ? phase.error : "";
    body = (
      <div className={styles.state}>
        <span className={`${styles.stateIcon} ${styles.stateDanger}`}>
          <Icon icon={TriangleAlertIcon} size="lg" />
        </span>
        <div className={styles.stateTitle}>{failTitle}</div>
        <div className={styles.stateText}>{failBody}</div>
        {!!error && <div className={`${styles.dangerNote} ${styles.mono}`}>{error}</div>}
        {view.rows.length > 0 && (
          <TxidList txids={view.rows.map((r) => r.txid)} onOpen={canExplore ? openTxid : undefined} />
        )}
      </div>
    );
    footer = (
      <>
        {view.rows.length > 0 && (
          <Button variant="quiet" onClick={toHistory}>
            {t("sendscreen.view-in-history")}
          </Button>
        )}
        <Button variant="primary" onClick={closeModal}>
          {t("sendscreen.back-to-send")}
        </Button>
      </>
    );
  }

  return (
    <Modal
      isOpen={modalIsOpen}
      onClose={closeModal}
      title={title}
      label={t("send.title")}
      footer={footer}
      dismissible={dismissible}
      size={hasVerificationCards ? "wide" : "regular"}
    >
      {body}
    </Modal>
  );
};

/** CSP-safe avatar: only ever renders a validated raster `data:` URI from main, else clean initials. */
const ProfileAvatar: React.FC<{ profile: ZcashMeProfile; tone: AvatarTone }> = ({ profile, tone }) => {
  const [dataUri, setDataUri] = useState<string | null>(null);
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    setDataUri(null);
    setFailed(false);
    if (!profile.profileImageUrl) return;
    let cancelled = false;
    fetchZcashMeAvatar(profile.profileImageUrl).then((uri) => {
      if (!cancelled && uri) setDataUri(uri);
    });
    return () => {
      cancelled = true;
    };
  }, [profile.profileImageUrl]);

  const displayName = profile.displayName || profile.username;
  if (dataUri && !failed) {
    return (
      <span className={styles.verifyAvatarFrame} aria-hidden="true">
        <img
          src={dataUri}
          alt=""
          data-testid="zcashme-avatar-img"
          className={styles.verifyAvatarImg}
          onError={() => setFailed(true)}
        />
      </span>
    );
  }
  return <Avatar tone={tone} name={displayName} size="regular" />;
};

type RecipientVerificationCardProps = {
  entry: RecipientVerificationEntry;
  acknowledged: boolean;
  onAcknowledgeChange: (checked: boolean) => void;
  onRetry: () => void;
};

/**
 * Architectural Zcash.me identity & verification pass rendered inside
 * SendConfirmModal right above the confirmation footer.
 */
const RecipientVerificationCard: React.FC<RecipientVerificationCardProps> = ({
  entry,
  acknowledged,
  onAcknowledgeChange,
  onRetry,
}) => {
  const { t } = useI18n();
  const { copy } = useCopy();
  const { loading, username, payingAddress, verdict } = entry;

  const openSafeExternal = (url: string | null) => {
    if (url && isSafeHttpsUrl(url)) {
      shell.openExternal(url);
    }
  };

  const isMismatch = verdict?.status === "address-mismatch";
  const cardToneClass = isMismatch
    ? `zeno-glass-danger ${styles.verifyCardDanger}`
    : verdict?.status === "unverified-profile" || verdict?.status === "mixnet-wait"
      ? styles.verifyCardWarning
      : verdict?.status === "verified-match"
        ? styles.verifyCardVerified
        : "";

  const routeIndicator =
    verdict && verdict.status === "mixnet-wait" ? (
      <span className={`${styles.verifyRoute} ${styles.verifyRouteWarn}`}>
        <span className={`${styles.routeDot} ${styles.routeDotWarn}`} aria-hidden="true" />
        <span>{t("zcashme.waiting-nym", { defaultValue: "Waiting for Nym" })}</span>
      </span>
    ) : verdict ? (
      <span className={`${styles.verifyRoute} ${verdict.transport === "nym" ? styles.verifyRouteNym : ""}`}>
        {verdict.transport === "nym" ? (
          <span className={`${styles.routeDot} ${styles.routeDotNym}`} aria-hidden="true" />
        ) : (
          <Icon icon={GlobeIcon} size="sm" />
        )}
        <span>
          {verdict.transport === "nym"
            ? t("zcashme.fetched-nym", { defaultValue: "Fetched via Nym Mixnet" })
            : t("zcashme.fetched-clearnet", { defaultValue: "Clearnet" })}
        </span>
      </span>
    ) : null;

  const hasProfile =
    verdict &&
    (verdict.status === "verified-match" ||
      verdict.status === "unverified-profile" ||
      verdict.status === "address-mismatch");

  const profileUrl = hasProfile ? zcashMeProfileUrl(verdict.profile.username) : null;
  const showZnsActive =
    hasProfile &&
    (verdict.profile.znsActive ||
      (verdict.status === "verified-match" && verdict.znsMatched) ||
      (verdict.status === "unverified-profile" && verdict.znsMatched));

  return (
    <section
      className={`${styles.verifyCard} ${cardToneClass}`}
      aria-label={t("zcashme.card-label", { defaultValue: "Recipient Identity & Verification" })}
      data-testid="zcashme-verification-card"
    >
      <div className={styles.verifyHeader}>
        <span className={styles.verifyHeading}>
          <Icon icon={isMismatch ? ShieldAlertIcon : ShieldCheckIcon} size="sm" />
          <span>{t("zcashme.card-title", { defaultValue: "Recipient Verification" })}</span>
        </span>
        {routeIndicator}
      </div>

      {loading ? (
        <div className={styles.verifyStatusLine}>
          {t("zcashme.checking", { username, defaultValue: "Checking @{username} on Zcash.me…" })}
        </div>
      ) : hasProfile ? (
        <>
          <div className={styles.verifyProfile}>
            <ProfileAvatar
              profile={verdict.profile}
              tone={isMismatch ? "danger" : verdict.status === "unverified-profile" ? "warning" : 1}
            />
            <div className={styles.verifyIdentity}>
              <div className={styles.verifyNameRow}>
                <span className={styles.verifyDisplayName}>
                  {verdict.profile.displayName || `@${verdict.profile.username}`}
                </span>
                <span className={styles.verifyHandle}>@{verdict.profile.username}</span>
                {verdict.profile.location && (
                  <span className={styles.verifyLocation}>
                    <span className={styles.statusSep} aria-hidden="true">
                      ·
                    </span>
                    <Icon icon={MapPinIcon} size="sm" />
                    <span>{verdict.profile.location}</span>
                  </span>
                )}
                {profileUrl && (
                  <IconButton
                    icon={SquareArrowOutUpRightIcon}
                    label={t("zcashme.open-profile", { defaultValue: "View on zcash.me" })}
                    onClick={() => openSafeExternal(profileUrl)}
                  />
                )}
              </div>
              {verdict.profile.bio && (
                <p className={`${styles.verifyBio} ${isMismatch ? styles.verifyBioCompact : ""}`}>
                  {verdict.profile.bio}
                </p>
              )}
            </div>
          </div>

          <div className={styles.verifyStatusInline}>
            {verdict.status === "verified-match" && (
              <span className={`${styles.statusItem} ${styles.statusVerified}`}>
                <Icon icon={BadgeCheckIcon} size="sm" />
                <span>{t("zcashme.verified-badge", { defaultValue: "Verified on Zcash.me" })}</span>
              </span>
            )}
            {verdict.status === "unverified-profile" && (
              <span className={`${styles.statusItem} ${styles.statusWarning}`}>
                <Icon icon={TriangleAlertIcon} size="sm" />
                <span>{t("zcashme.unverified-badge", { defaultValue: "Unverified Address" })}</span>
              </span>
            )}
            {verdict.status === "address-mismatch" && (
              <span className={`${styles.statusItem} ${styles.statusDanger}`}>
                <Icon icon={ShieldAlertIcon} size="sm" />
                <span>{t("zcashme.mismatch-badge", { defaultValue: "Address Mismatch Warning" })}</span>
              </span>
            )}
            {showZnsActive && (
              <>
                <span className={styles.statusSep} aria-hidden="true">
                  ·
                </span>
                <span className={`${styles.statusItem} ${styles.statusZns}`}>
                  <Icon icon={CheckIcon} size="sm" />
                  <span>{t("zcashme.zns-active", { defaultValue: "ZNS Active" })}</span>
                </span>
              </>
            )}
          </div>

          {verdict.status === "unverified-profile" && (
            <div className={styles.verifyCaution}>
              <Icon icon={TriangleAlertIcon} size="sm" />
              <span>
                {t("zcashme.unverified-note", {
                  defaultValue:
                    "This Zcash.me profile has not verified ownership of its address. Double-check the address before sending.",
                })}
              </span>
            </div>
          )}

          {verdict.status === "address-mismatch" && (
            <div className={styles.mismatchBox} role="alert" data-testid="zcashme-mismatch-warning">
              <div className={styles.mismatchTitle}>
                <Icon icon={ShieldAlertIcon} size="sm" />
                <span>
                  {t("zcashme.mismatch-title", {
                    defaultValue: "ZNS on-chain address and Zcash.me directory address do not match",
                  })}
                </span>
              </div>
              <div className={styles.mismatchRows}>
                <div className={styles.mismatchRow}>
                  <span className={styles.mismatchLabel}>
                    {t("zcashme.zns-onchain-address", { defaultValue: "ZNS on-chain address" })}
                    {payingAddress === verdict.znsAddress && (
                      <span className={styles.mismatchPaying}>
                        {" "}
                        ({t("zcashme.paying-this", { defaultValue: "paying" })})
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    className={`${styles.mismatchAddr} ${styles.mono}`}
                    title={verdict.znsAddress}
                    onClick={() => copy(verdict.znsAddress, t("history.addresscopied"))}
                  >
                    {Utils.trimToSmall(verdict.znsAddress, 10)}
                  </button>
                </div>
                <div className={styles.mismatchRow}>
                  <span className={styles.mismatchLabel}>
                    {t("zcashme.directory-address", { defaultValue: "Zcash.me directory address" })}
                    {payingAddress === verdict.profileAddress && (
                      <span className={styles.mismatchPaying}>
                        {" "}
                        ({t("zcashme.paying-this", { defaultValue: "paying" })})
                      </span>
                    )}
                  </span>
                  <button
                    type="button"
                    className={`${styles.mismatchAddr} ${styles.mono}`}
                    title={verdict.profileAddress}
                    onClick={() => copy(verdict.profileAddress, t("history.addresscopied"))}
                  >
                    {Utils.trimToSmall(verdict.profileAddress, 10)}
                  </button>
                </div>
              </div>
              <Checkbox
                className={styles.mismatchAck}
                checked={acknowledged}
                onChange={(e) => onAcknowledgeChange(e.target.checked)}
                label={t("zcashme.mismatch-ack", {
                  defaultValue:
                    "I understand the ZNS on-chain and Zcash.me addresses differ, and I want to proceed.",
                })}
              />
            </div>
          )}

          {verdict.profile.links.length > 0 && (
            <div className={styles.verifyLinksBlock}>
              <div className={styles.verifyLinksLabel}>
                {t("zcashme.social-links", { defaultValue: "Verified social accounts" })}
              </div>
              <div className={styles.verifyLinks}>
                {verdict.profile.links.map((link: ZcashMeLink) => {
                  const platformPrefix =
                    link.platform && !link.label.toLowerCase().includes(link.platform.toLowerCase())
                      ? `${link.platform} · `
                      : "";
                  return (
                    <button
                      key={link.url}
                      type="button"
                      className={styles.socialChip}
                      title={link.url}
                      onClick={() => openSafeExternal(link.url)}
                    >
                      <span>
                        {platformPrefix}
                        {link.label}
                      </span>
                      <Icon icon={SquareArrowOutUpRightIcon} size="sm" />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      ) : verdict?.status === "mixnet-wait" ? (
        <div className={styles.verifyStatusRow}>
          <span className={styles.verifyStatusLine}>
            {t("zcashme.mixnet-wait-modal", {
              username,
              defaultValue: "Waiting for Nym mixnet to verify @{username} on Zcash.me.",
            })}
          </span>
          <Button variant="quiet" size="small" icon={RefreshCwIcon} onClick={onRetry}>
            {t("zcashme.retry", { defaultValue: "Retry" })}
          </Button>
        </div>
      ) : verdict?.status === "error" ? (
        <div className={styles.verifyStatusRow}>
          <span className={styles.verifyStatusLine}>
            {t("zcashme.error-modal", {
              username,
              defaultValue: "Could not verify @{username} on Zcash.me right now.",
            })}
          </span>
          <Button variant="quiet" size="small" icon={RefreshCwIcon} onClick={onRetry}>
            {t("zcashme.retry", { defaultValue: "Retry" })}
          </Button>
        </div>
      ) : (
        <div className={styles.verifyStatusLine}>
          {t("zcashme.not-found-modal", {
            username,
            defaultValue: "No Zcash.me profile found for @{username}.",
          })}
        </div>
      )}
    </section>
  );
};

/** A privacy level as clean borderless Swiss telemetry; an unknown verdict as plain text. */
const PrivacyBadge: React.FC<{ level: string }> = ({ level }) => {
  const { t } = useI18n();
  const look = PRIVACY_LOOK[level];
  return look ? <StatusInline tone={look.tone}>{t(look.key)}</StatusInline> : <>{level}</>;
};

type RecipientSummaryProps = {
  toaddr: ToAddrClass;
  index: number;
  /** The contact it is filed under, or the ZNS name it was reached by. */
  name?: string;
  /** Each recipient's own level, in a batch only: the transaction's is stated under them all. */
  privacyLevel?: string;
  currency: string;
  fiat: string;
  /** What looking the recipient's ZNS name up again found, if it was one. */
  znsCheck?: ZnsCheckType;
};

const RecipientSummary: React.FC<RecipientSummaryProps> = ({
  toaddr,
  index,
  name,
  privacyLevel,
  currency,
  fiat,
  znsCheck,
}) => {
  const { t } = useI18n();
  // One press reveals the whole address and copies it, the gesture the
  // transfer detail and the address book already use.
  const [expandAddress, setExpandAddress] = useState<boolean>(false);
  const { copy } = useCopy();
  const requestLine: string = [toaddr.label, toaddr.message].filter(Boolean).join(" / ");
  const memoText: string = `${toaddr.memo ?? ""}${toaddr.memoReplyTo ?? ""}`;

  return (
    <div>
      <div className={styles.recipient}>
        {name ? <Avatar tone={toaddr.znsAlias ? 5 : 2} name={name} /> : <span className={styles.numberMark}>{index + 1}</span>}
        <div className={styles.recipientMain}>
          <div className={styles.recipientName}>{name || t("sendscreen.recipient-n", { n: index + 1 })}</div>
          {!!requestLine && <div className={styles.recipientLine}>{requestLine}</div>}
          <button
            type="button"
            className={styles.address}
            aria-label="Copy address"
            title={toaddr.to}
            onClick={() => {
              copy(toaddr.to, t("history.addresscopied"));
              setExpandAddress(true);
            }}
          >
            {expandAddress ? toaddr.to : Utils.trimToSmall(toaddr.to, 10)}
          </button>
          {!!memoText && (
            <div className={styles.memo} title={memoText}>
              <Icon icon={MailIcon} size="sm" />
              <span>{memoText}</span>
            </div>
          )}
        </div>
        <div className={styles.recipientAmount}>
          <div className={styles.amount}>
            {Utils.maxPrecisionTrimmed(toaddr.amount)} {currency}
          </div>
          {!!fiat && <div className={styles.valueSub}>{fiat}</div>}
          {privacyLevel !== undefined && <PrivacyBadge level={privacyLevel} />}
        </div>
      </div>

      {znsCheck?.kind === "changed" && (
        <div className={styles.znsDiff}>
          <div className={styles.znsDiffTitle}>
            <Icon icon={TriangleAlertIcon} size="sm" />
            <span>{t("send.zns-changed-title", { name: znsCheck.alias })}</span>
          </div>
          <div className={styles.znsDiffRow}>
            <span>{t("sendscreen.zns-saved")}</span>
            <span className={`${styles.mono} ${styles.znsOld}`}>{Utils.trimToSmall(znsCheck.previous, 9)}</span>
          </div>
          <div className={styles.znsDiffRow}>
            <span>{t("sendscreen.zns-now")}</span>
            <span className={`${styles.mono} ${styles.znsNew}`}>{Utils.trimToSmall(toaddr.to, 9)}</span>
          </div>
          <div className={styles.znsDiffNote}>{t("sendscreen.zns-changed-note", { name: name ?? znsCheck.alias })}</div>
        </div>
      )}
      {znsCheck?.kind === "unchecked" && (
        <div className={styles.recipientLine}>{t("send.zns-unchecked", { name: znsCheck.alias })}</div>
      )}
    </div>
  );
};

type TxidListProps = {
  txids: string[];
  /** Opens a txid in the block explorer; absent on regtest. */
  onOpen?: (txid: string) => void;
  status?: React.ReactNode;
};

/** The transactions a send made, each copied by a press and opened in the explorer. */
export const TxidList: React.FC<TxidListProps> = ({ txids, onOpen, status }) => {
  const { t } = useI18n();
  const { copied, copy } = useCopy(1500);
  const [copiedId, setCopiedId] = useState<string>("");
  return (
    <div className={styles.txids}>
      <DetailList>
        {txids.map((txid: string, i: number) => (
          <DetailRow
            key={txid}
            label={txids.length > 1 ? `TXID #${i + 1}` : "TXID"}
            mono
            value={
              <span className={styles.txidValue}>
                <button
                  type="button"
                  className={styles.copyInline}
                  aria-label={t("sendscreen.copy-txid")}
                  onClick={() => {
                    copy(txid, t("history.txcopied"));
                    setCopiedId(txid);
                  }}
                >
                  {Utils.trimToSmall(txid, 8)}
                  <Icon icon={copied && copiedId === txid ? CheckIcon : CopyIcon} size="sm" />
                </button>
                {onOpen && (
                  <IconButton
                    icon={SquareArrowOutUpRightIcon}
                    label={t("sendscreen.open-explorer")}
                    onClick={() => onOpen(txid)}
                  />
                )}
              </span>
            }
          />
        ))}
        {status && <DetailRow label={t("sendscreen.status")} value={status} />}
      </DetailList>
    </div>
  );
};

export default SendConfirmModal;
