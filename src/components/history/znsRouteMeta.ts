import { AlertCircleIcon, Clock3Icon, DatabaseIcon, GlobeIcon, type LucideIcon, ShieldCheckIcon } from "lucide-react";
import type { Translate } from "../../i18n/i18n";
import type { Tone } from "../ui/Badge";
import type { ZnsTransport } from "../../utils/zns";
import type { ZnsReverseErrorReason, ZnsReverseTransport } from "../../utils/znsReverse";

export type ZnsRouteMeta = {
  /** Full label for toolbar status indicator (e.g. "ZNS via Nym"). */
  label: string;
  /** Compact label for inline row/detail badge (e.g. "Nym", "Clearnet"). */
  shortLabel: string;
  /** Honest hover/screen-reader explanation of the privacy transport. */
  tooltip: string;
  /** Zingo PC Badge/StatusPill tone. */
  tone: Tone;
  /** Lucide icon matching the transport state. */
  icon: LucideIcon;
  /** True when the user can retry (waiting or transient failure). */
  retryable: boolean;
};

/**
 * Translates ZNS reverse-lookup transport & error state into honest,
 * non-misleading UI labels, tones, and tooltips.
 */
export function describeZnsReverseRoute(
  transport: ZnsReverseTransport | null | undefined,
  originTransport: ZnsTransport | null | undefined,
  t: Translate,
  opts: { loading?: boolean; error?: ZnsReverseErrorReason | null } = {},
): ZnsRouteMeta | null {
  const { loading = false, error = null } = opts;

  if (transport === "mixnet-wait" || error === "mixnet-not-ready") {
    return {
      label: t("history.zns-waiting-nym", { defaultValue: "ZNS: Waiting for Nym" }),
      shortLabel: "",
      tooltip: t("history.zns-tip-waiting-nym", {
        defaultValue:
          "Reverse lookup is paused until Nym Mixnet finishes connecting (fail-closed — no clearnet fallback)",
      }),
      tone: "warning",
      icon: Clock3Icon,
      retryable: true,
    };
  }

  if (transport === "nym") {
    return {
      label: t("history.zns-via-nym", { defaultValue: "ZNS via Nym" }),
      shortLabel: t("history.zns-badge-nym", { defaultValue: "Nym" }),
      tooltip: t("history.zns-tip-nym", { defaultValue: "Resolved privately via Nym Mixnet" }),
      tone: "nym",
      icon: ShieldCheckIcon,
      retryable: false,
    };
  }

  if (transport === "clearnet") {
    return {
      label: t("history.zns-via-clearnet", { defaultValue: "ZNS via Clearnet" }),
      shortLabel: t("history.zns-badge-clearnet", { defaultValue: "Clearnet" }),
      tooltip: t("history.zns-tip-clearnet", {
        defaultValue: "Mixnet Mode is off — resolved over Clearnet",
      }),
      tone: "warning",
      icon: GlobeIcon,
      retryable: false,
    };
  }

  if (transport === "cache") {
    if (originTransport === "nym") {
      return {
        label: t("history.zns-via-nym-cached", { defaultValue: "ZNS via Nym (cached)" }),
        shortLabel: t("history.zns-badge-nym", { defaultValue: "Nym" }),
        tooltip: t("history.zns-tip-nym-cached", {
          defaultValue: "Served from local cache (originally resolved via Nym Mixnet)",
        }),
        tone: "nym",
        icon: ShieldCheckIcon,
        retryable: false,
      };
    }
    if (originTransport === "clearnet") {
      return {
        label: t("history.zns-via-clearnet-cached", { defaultValue: "ZNS via Clearnet (cached)" }),
        shortLabel: t("history.zns-badge-clearnet", { defaultValue: "Clearnet" }),
        tooltip: t("history.zns-tip-clearnet-cached", {
          defaultValue: "Served from local cache (originally resolved over Clearnet while Mixnet Mode was off)",
        }),
        tone: "warning",
        icon: GlobeIcon,
        retryable: false,
      };
    }
    return {
      label: t("history.zns-cached", { defaultValue: "ZNS cached" }),
      shortLabel: t("history.zns-badge-cached", { defaultValue: "Cached" }),
      tooltip: t("history.zns-tip-cached", { defaultValue: "Served from local cache" }),
      tone: "muted",
      icon: DatabaseIcon,
      retryable: false,
    };
  }

  if (loading) {
    return {
      label: t("history.zns-resolving", { defaultValue: "Resolving ZNS…" }),
      shortLabel: "",
      tooltip: t("history.zns-resolving", { defaultValue: "Resolving ZNS…" }),
      tone: "muted",
      icon: Clock3Icon,
      retryable: false,
    };
  }

  if (error === "mixnet-error") {
    return {
      label: t("history.zns-unavailable", { defaultValue: "ZNS unavailable" }),
      shortLabel: "",
      tooltip: t("history.zns-tip-mixnet-error", {
        defaultValue: "Nym Mixnet lookup failed (fail-closed — no clearnet fallback)",
      }),
      tone: "muted",
      icon: AlertCircleIcon,
      retryable: true,
    };
  }

  if (error === "network") {
    return {
      label: t("history.zns-unavailable", { defaultValue: "ZNS unavailable" }),
      shortLabel: "",
      tooltip: t("history.zns-tip-network-error", {
        defaultValue: "Could not reach ZNS resolver",
      }),
      tone: "muted",
      icon: AlertCircleIcon,
      retryable: true,
    };
  }

  return null;
}
