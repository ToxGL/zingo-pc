import React, { useEffect, useState } from "react";
import { BadgeCheckIcon, GlobeIcon, Link2Icon, ShieldAlertIcon, TriangleAlertIcon } from "lucide-react";
import styles from "../Send.module.css";
import Utils from "../../../utils/utils";
import { isZnsAlias, resolveZnsAlias } from "../../../utils/zns";
import {
  evaluateRecipientVerification,
  extractSlashHandle,
  isSlashHandle,
  lookupZcashMeProfile,
  type PrivacyTransport,
  type VerificationVerdict,
  type ZcashMeLookupResult,
} from "../../../utils/zcashMe";
import { ServerChainNameEnum } from "../../appstate";
import Icon from "../../ui/Icon";
import { useI18n } from "../../../i18n/i18n";

/** How long the field waits after the last keystroke before it looks a name up. */
export const NAME_LOOKUP_MS = 700;

/** Max time a secondary Zcash.me lookup may delay showing a ZNS result. */
const ZCASH_ME_PREVIEW_TIMEOUT_MS = 5000;

/** Text that starts like a Zcash address or URI, never a name. */
const ADDRESS_LIKE = /^(u1|utest1|uregtest1|zs1|ztestsapling|zregtestsapling|t1|t3|tm|tex|zcash:)/i;
/** A name the protocol allows, typed without its suffix. */
const BARE_NAME = /^[a-z0-9]{1,62}$/;

/**
 * The Zcash Name or Zcash.me slash handle `text` would be:
 *   - "maria" -> "maria.zec"
 *   - "maria.zcash" -> "maria.zcash"
 *   - "/yoshi" -> "/yoshi"
 * Empty when it is neither a name nor a slash handle.
 */
export const nameQueryOf = (text: string): string => {
  const typed = text.trim().toLowerCase();
  if (!typed || ADDRESS_LIKE.test(typed)) return "";
  if (isSlashHandle(typed)) {
    const handle = extractSlashHandle(typed);
    return handle ? `/${handle}` : "";
  }
  if (isZnsAlias(typed)) return typed;
  return BARE_NAME.test(typed) ? `${typed}.zec` : "";
};

export type NameLookup =
  | { kind: "none" }
  | { kind: "loading"; name: string; source?: "zns" | "zcashme" }
  | {
      kind: "found";
      name: string;
      address: string;
      source?: "zns" | "zcashme";
      transport?: PrivacyTransport;
      zcashMe?: VerificationVerdict;
    }
  | { kind: "missing"; name: string; source?: "zns" | "zcashme"; transport?: PrivacyTransport }
  | {
      kind: "failed";
      name: string;
      source?: "zns" | "zcashme";
      mixnetWait?: boolean;
      transport?: PrivacyTransport;
    };

type NameResultProps = {
  lookup: Exclude<NameLookup, { kind: "none" }>;
  /** The label of the contact that holds the address the name points to. */
  contact?: string;
  onPick: (name: string, address: string) => void;
};

/** Runs `promise` with a clean timeout that never leaves a dangling timer. */
async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ms);
      }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** The name or `/handle` being looked up under the recipient field, with live Zcash.me verification preview. */
const NameResult: React.FC<NameResultProps> = ({ lookup, contact, onPick }) => {
  const { t } = useI18n();

  const verdict = lookup.kind === "found" ? lookup.zcashMe : undefined;
  const profile =
    verdict &&
    (verdict.status === "verified-match" ||
      verdict.status === "unverified-profile" ||
      verdict.status === "address-mismatch")
      ? verdict.profile
      : null;

  const route = lookup.kind !== "loading" ? (lookup.transport ?? verdict?.transport) : undefined;
  const linkCount = profile?.links.length ?? 0;

  let line: string;
  if (lookup.kind === "loading") {
    line = t("zcashme.looking-up", { defaultValue: "Looking it up…" });
  } else if (lookup.kind === "missing") {
    line =
      lookup.source === "zcashme"
        ? t("zcashme.handle-not-found", { defaultValue: "No Zcash.me profile found for this handle." })
        : t("zcashme.name-not-found", { defaultValue: "No one has this name yet. Check the spelling." });
  } else if (lookup.kind === "failed") {
    line = lookup.mixnetWait
      ? t("zcashme.mixnet-wait-short", { defaultValue: "Waiting for Nym mixnet to connect…" })
      : t("zcashme.lookup-failed", { defaultValue: "Could not look the name up right now. Try again in a moment." });
  } else {
    const base = `${contact ? `Your contact ${contact}` : "Not in your contacts"} · ${Utils.trimToSmall(lookup.address, 6)}`;
    const linksPart =
      linkCount > 0
        ? ` · ${
            linkCount === 1
              ? t("zcashme.link-one", { defaultValue: "1 verified link" })
              : t("zcashme.link-many", { count: linkCount, defaultValue: "{count} verified links" })
          }`
        : "";
    line = `${base}${linksPart}`;
  }

  const isErrorTone =
    lookup.kind === "missing" || (lookup.kind === "failed" && !lookup.mixnetWait);
  const isWarnTone = lookup.kind === "failed" && Boolean(lookup.mixnetWait);

  const hasVerdictTag =
    verdict?.status === "verified-match" ||
    verdict?.status === "unverified-profile" ||
    verdict?.status === "address-mismatch";

  const meta = (
    <span className={styles.nameInlineMeta}>
      {verdict?.status === "verified-match" && (
        <span className={`${styles.inlineMetaItem} ${styles.inlineMetaAccent}`}>
          <Icon icon={BadgeCheckIcon} size="sm" />
          <span>{t("zcashme.verified-short", { defaultValue: "Verified" })}</span>
        </span>
      )}
      {verdict?.status === "unverified-profile" && (
        <span className={`${styles.inlineMetaItem} ${styles.inlineMetaWarn}`}>
          <Icon icon={TriangleAlertIcon} size="sm" />
          <span>{t("zcashme.unverified-short", { defaultValue: "Unverified" })}</span>
        </span>
      )}
      {verdict?.status === "address-mismatch" && (
        <span className={`${styles.inlineMetaItem} ${styles.inlineMetaDanger}`}>
          <Icon icon={ShieldAlertIcon} size="sm" />
          <span>{t("zcashme.mismatch-short", { defaultValue: "Address mismatch" })}</span>
        </span>
      )}
      {lookup.kind === "found" && route && hasVerdictTag && (
        <span className={styles.inlineMetaSep} aria-hidden="true">
          ·
        </span>
      )}
      {lookup.kind === "found" && route === "nym" && (
        <span className={`${styles.inlineMetaItem} ${styles.inlineMetaNym}`}>
          <span className={styles.nymDot} aria-hidden="true" />
          <span>{t("zcashme.route-nym-short", { defaultValue: "Nym" })}</span>
        </span>
      )}
      {lookup.kind === "found" && route === "clearnet" && (
        <span className={styles.inlineMetaItem}>
          <Icon icon={GlobeIcon} size="sm" />
          <span>{t("zcashme.route-clearnet-short", { defaultValue: "Clearnet" })}</span>
        </span>
      )}
    </span>
  );

  const body = (
    <>
      <div className={styles.nameResultHead}>
        <span className={styles.nameResultTitle}>
          <span>{lookup.name}</span>
          {profile?.displayName && profile.displayName.toLowerCase() !== lookup.name.toLowerCase() && (
            <span className={styles.nameResultDisplayName}>· {profile.displayName}</span>
          )}
        </span>
        {meta}
      </div>
      <div
        className={`${styles.nameResultSub} ${
          isErrorTone ? styles.nameResultErr : isWarnTone ? styles.nameResultWarn : ""
        }`}
      >
        {linkCount > 0 && lookup.kind === "found" && <Icon icon={Link2Icon} size="sm" />}
        <span>{line}</span>
      </div>
      {verdict?.status === "address-mismatch" && (
        <div className={styles.nameResultMismatch}>
          <Icon icon={ShieldAlertIcon} size="sm" />
          <span>
            {t("zcashme.preview-mismatch-note", {
              defaultValue: "ZNS on-chain address differs from Zcash.me profile — verify before sending.",
            })}
          </span>
        </div>
      )}
    </>
  );

  return lookup.kind === "found" ? (
    <button
      type="button"
      aria-label={`Pay ${lookup.name}`}
      onClick={() => onPick(lookup.name, lookup.address)}
      className={`${styles.nameResult} ${styles.nameResultButton} ${
        verdict?.status === "address-mismatch"
          ? styles.nameResultDanger
          : verdict?.status === "verified-match"
            ? styles.nameResultVerified
            : ""
      }`}
    >
      {body}
    </button>
  ) : (
    <div role="status" className={styles.nameResult}>
      {body}
    </div>
  );
};

export default NameResult;

/**
 * Looks up a ZNS name or `/username` slash handle after a short typing pause,
 * enriching results with live Zcash.me profile verification and Nym/clearnet
 * privacy route indicators.
 */
export function useNameLookup(nameQuery: string, chain: ServerChainNameEnum | ""): NameLookup {
  const [lookup, setLookup] = useState<NameLookup>({ kind: "none" });
  useEffect(() => {
    if (!nameQuery) {
      setLookup({ kind: "none" });
      return;
    }
    const slash = isSlashHandle(nameQuery);
    setLookup({ kind: "loading", name: nameQuery, source: slash ? "zcashme" : "zns" });
    let cancelled = false;

    const id = setTimeout(async () => {
      if (slash) {
        const bare = extractSlashHandle(nameQuery) ?? "";
        const canCheckZns =
          BARE_NAME.test(bare) &&
          (chain === ServerChainNameEnum.mainChainName || chain === ServerChainNameEnum.testChainName);

        const [zcashMeRes, znsRes] = await Promise.all([
          lookupZcashMeProfile(nameQuery),
          canCheckZns
            ? withTimeout(resolveZnsAlias(`${bare}.zcash`, chain), ZCASH_ME_PREVIEW_TIMEOUT_MS)
            : Promise.resolve(null),
        ]);
        if (cancelled) return;

        if (!zcashMeRes.ok) {
          if (zcashMeRes.reason === "not-found") {
            setLookup({ kind: "missing", name: nameQuery, source: "zcashme", transport: zcashMeRes.transport });
          } else if (zcashMeRes.reason === "mixnet-not-ready") {
            setLookup({
              kind: "failed",
              name: nameQuery,
              source: "zcashme",
              mixnetWait: true,
              transport: zcashMeRes.transport,
            });
          } else {
            setLookup({ kind: "failed", name: nameQuery, source: "zcashme", transport: zcashMeRes.transport });
          }
          return;
        }

        const znsAddr = znsRes && znsRes.ok ? znsRes.address : null;
        const resolvedAddress = zcashMeRes.profile.address || znsAddr;
        if (!resolvedAddress) {
          setLookup({ kind: "missing", name: nameQuery, source: "zcashme", transport: zcashMeRes.transport });
          return;
        }

        const verdict = evaluateRecipientVerification(zcashMeRes, znsAddr);
        setLookup({
          kind: "found",
          name: nameQuery,
          address: resolvedAddress,
          source: "zcashme",
          transport: zcashMeRes.transport,
          zcashMe: verdict,
        });
        return;
      }

      const [znsRes, zcashMeRes] = await Promise.all([
        resolveZnsAlias(nameQuery, chain),
        withTimeout<ZcashMeLookupResult>(lookupZcashMeProfile(nameQuery), ZCASH_ME_PREVIEW_TIMEOUT_MS),
      ]);
      if (cancelled) return;

      const znsTransport = (znsRes as { transport?: PrivacyTransport }).transport;
      if (znsRes.ok) {
        const verdict = zcashMeRes ? evaluateRecipientVerification(zcashMeRes, znsRes.address) : undefined;
        setLookup({
          kind: "found",
          name: nameQuery,
          address: znsRes.address,
          source: "zns",
          transport: znsTransport ?? verdict?.transport,
          zcashMe: verdict,
        });
        return;
      }

      const reason = (znsRes as { reason?: string }).reason;
      if (reason === "mixnet-not-ready") {
        setLookup({
          kind: "failed",
          name: nameQuery,
          source: "zns",
          mixnetWait: true,
          transport: znsTransport,
        });
      } else if (reason === "network" || reason === "mixnet-error") {
        setLookup({ kind: "failed", name: nameQuery, source: "zns", transport: znsTransport });
      } else {
        setLookup({ kind: "missing", name: nameQuery, source: "zns", transport: znsTransport });
      }
    }, NAME_LOOKUP_MS);

    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [nameQuery, chain]);
  return lookup;
}
