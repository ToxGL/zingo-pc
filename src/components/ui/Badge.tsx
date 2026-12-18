import React from "react";
import type { LucideIcon } from "lucide-react";
import Icon from "./Icon";
import styles from "./Surface.module.css";

export type Tone = "accent" | "warning" | "danger" | "muted" | "nym" | "viewOnly" | "transparent" | "contact" | "zns";

const toneClass: Record<Tone, string> = {
  accent: styles.toneAccent,
  warning: styles.toneWarning,
  danger: styles.toneDanger,
  muted: styles.toneMuted,
  nym: styles.toneNym,
  viewOnly: styles.toneViewOnly,
  transparent: styles.toneTransparent,
  contact: styles.category2,
  zns: styles.category5,
};

const statusToneClass: Record<Tone, string> = {
  accent: "zeno-status-accent",
  warning: "zeno-status-warning",
  danger: "zeno-status-danger",
  muted: "zeno-status-muted",
  nym: "zeno-status-nym",
  viewOnly: "zeno-status-viewonly",
  transparent: "zeno-status-warning",
  contact: "zeno-status-viewonly",
  zns: "zeno-status-zns",
};

const facetToneClass: Record<Tone, string> = {
  accent: "zeno-facet-accent",
  warning: "zeno-facet-warning",
  danger: "zeno-facet-danger",
  muted: "zeno-facet-muted",
  nym: "zeno-facet-accent",
  viewOnly: "zeno-facet-contact",
  transparent: "zeno-facet-warning",
  contact: "zeno-facet-contact",
  zns: "zeno-facet-zns",
};

function hasLeadingBullet(node: React.ReactNode): boolean {
  if (typeof node === "string") return /^\s*[●•]/.test(node);
  if (Array.isArray(node) && node.length > 0) return hasLeadingBullet(node[0]);
  return false;
}

type BadgeProps = {
  tone: Tone;
  icon?: LucideIcon;
  children: React.ReactNode;
  className?: string;
};

/** Architectural 6px frosted-glass micro-facet for structural metadata (ZNS, Contact, Shielded). */
export const Badge = ({ tone, icon, children, className }: BadgeProps) => (
  <span className={[styles.badge, toneClass[tone], className ?? ""].filter(Boolean).join(" ")}>
    {icon && <Icon icon={icon} size="sm" />}
    {children}
  </span>
);

/** Borderless Swiss horological telemetry for live states (Synced, Confirmed, Pending, Failed). */
export const StatusPill = ({ tone, icon, children, className }: BadgeProps) => {
  const autoDot = !icon && !hasLeadingBullet(children);
  return (
    <span
      className={[styles.pill, toneClass[tone], autoDot ? styles.pillDot : "", className ?? ""]
        .filter(Boolean)
        .join(" ")}
    >
      {icon && <Icon icon={icon} size="sm" />}
      {children}
    </span>
  );
};

/** Explicit borderless horological status telemetry using global `.zeno-status-inline` classes. */
export const StatusInline = ({
  tone = "muted",
  dot = true,
  icon,
  children,
  className,
}: {
  tone?: Tone;
  dot?: boolean;
  icon?: LucideIcon;
  children: React.ReactNode;
  className?: string;
}) => (
  <span className={["zeno-status-inline", statusToneClass[tone], className ?? ""].filter(Boolean).join(" ")}>
    {icon ? <Icon icon={icon} size="sm" /> : dot ? <span className="zeno-status-dot" aria-hidden="true" /> : null}
    {children}
  </span>
);

/** Explicit 6px Liquid Glass micro-facet using global `.zeno-facet` classes. */
export const Facet = ({
  tone = "muted",
  icon,
  children,
  className,
}: {
  tone?: Tone;
  icon?: LucideIcon;
  children: React.ReactNode;
  className?: string;
}) => (
  <span className={["zeno-facet", facetToneClass[tone], className ?? ""].filter(Boolean).join(" ")}>
    {icon && <Icon icon={icon} size="sm" />}
    {children}
  </span>
);
