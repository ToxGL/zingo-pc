import React, { useContext, useMemo, useState } from "react";
import { ChevronDownIcon, RotateCwIcon } from "lucide-react";
import { ContextApp } from "../../../context/ContextAppState";
import { SyncStatusScanRangeType } from "../../appstate";
import { useI18n } from "../../../i18n/i18n";
import { MAP_COLS, SCAN_LEGEND, SCAN_STATE_COLOR, ScanStateType, scanCells } from "../scanMap";
import { Card } from "../../ui/Card";
import Button from "../../ui/Button";
import Icon from "../../ui/Icon";
import InfoTip from "../../ui/InfoTip";
import styles from "../Dashboard.module.css";

type SyncCardProps = {
  /** Two decimals, truncated; null before the figure has been fetched. */
  scanPercent: string | null;
  scanIsComplete: boolean;
  expanded: boolean;
  onToggle: () => void;
  doRescan: () => void;
};

/** One precision telemetry line on the scan, with the nonlinear scanning map one click away. */
const SyncCard = ({ scanPercent, scanIsComplete, expanded, onToggle, doRescan }: SyncCardProps) => {
  const { t } = useI18n();
  const { info, syncingStatus, birthday } = useContext(ContextApp);
  const [hover, setHover] = useState<string | null>(null);
  const [lit, setLit] = useState<ScanStateType | null>(null);

  const ranges: SyncStatusScanRangeType[] = useMemo(() => syncingStatus.scan_ranges ?? [], [syncingStatus.scan_ranges]);
  const cells = useMemo(() => scanCells(ranges), [ranges]);
  const hasMap: boolean = birthday >= 0 && !!syncingStatus.scan_ranges && cells.length > 0;

  // A stopped session leaves its last figures behind while the chain goes on,
  // so its percentage says it is the last thing measured, never "synced".
  const stopped: boolean = !!syncingStatus.stopped;
  const done: boolean = scanIsComplete && !stopped;
  const clampedPct: number = scanPercent === null ? 0 : Math.min(100, Math.max(0, Number(scanPercent)));
  const headline: string =
    scanPercent === null
      ? t("syncing")
      : stopped
        ? t("dashboard.headline-stopped", { n: scanPercent })
        : done
          ? t("dashboard.headline-synced", { n: scanPercent })
          : t("dashboard.headline-scanning", { n: scanPercent });

  const behind: number = info.latestBlock > 0 ? Math.max(0, info.latestBlock - info.walletHeight) : -1;

  const from: number = cells.length ? cells[0].from : 0;
  const to: number = cells.length ? cells[cells.length - 1].to : 0;

  const dotToneClass = done
    ? styles.syncDotDone
    : stopped
      ? styles.syncDotStopped
      : styles.syncDotScanning;

  return (
    <Card className={`${styles.syncCard} zeno-glass-vault`}>
      <div className={styles.syncHead}>
        <div className={styles.syncLeft}>
          <span className={`${styles.syncOpticalDot} ${dotToneClass}`} aria-hidden="true" />
          <span
            className={`${styles.headline} ${done || scanPercent === null ? "" : styles.headlineSyncing}`}
            data-testid="sync-headline"
          >
            {headline}
          </span>
          {scanPercent !== null && (
            <div
              className={`${styles.syncProgressTrack} zeno-hairline-progress`}
              role="progressbar"
              aria-label={headline}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(clampedPct)}
            >
              <span
                className={`zeno-hairline-progress-fill ${done ? "" : "zeno-hairline-progress-fill-syncing"}`}
                style={{ width: `${clampedPct}%` }}
              />
            </div>
          )}
          {info.walletHeight > 0 && (
            <span className={styles.meta}>
              <span className="zeno-meta-sep" aria-hidden="true">
                ·
              </span>
              <span>
                {t("sync.wallet")} <strong>#{info.walletHeight.toLocaleString()}</strong>
              </span>
              {behind >= 0 && (
                <>
                  <span className="zeno-meta-sep" aria-hidden="true">
                    ·
                  </span>
                  <span>
                    {t("sync.behind")}{" "}
                    <strong className={behind === 0 ? styles.behindZero : styles.behindSome}>
                      {behind.toLocaleString()}
                    </strong>
                  </span>
                </>
              )}
            </span>
          )}
        </div>

        <div className={styles.syncRight}>
          <Button variant="quiet" size="small" icon={RotateCwIcon} onClick={doRescan}>
            {t("sync.rescan")}
          </Button>
          <InfoTip label={t("sync.info-acc")}>{t("sync.tip-text")}</InfoTip>
          {hasMap && (
            <Button variant="quiet" size="small" aria-expanded={expanded} onClick={onToggle}>
              {expanded ? t("ironwoodbanner.hide") : t("server.details")}
              <Icon icon={ChevronDownIcon} size="sm" className={styles.chevron} />
            </Button>
          )}
        </div>
      </div>

      {hasMap && expanded && (
        <div className={styles.syncDrawer}>
          <div className={styles.drawerTop}>
            <span>{t("dashboard.map-title", { from: from.toLocaleString(), to: to.toLocaleString() })}</span>
            <span className={styles.hoverInfo}>{hover ?? t("dashboard.map-hover")}</span>
          </div>
          <div className={`${styles.mapStrip} zeno-glass-inset`}>
            <div className={styles.cellGrid} data-testid="scan-map" data-cols={MAP_COLS}>
              {cells.map((c, i) => {
                const rangeInfo: string = `#${c.from.toLocaleString()}–#${c.to.toLocaleString()} · ${t(
                  SCAN_LEGEND.find((l) => l.state === c.state)!.key,
                )}`;
                return (
                  <div
                    key={i}
                    className={`${styles.cell} ${lit && lit !== c.state ? styles.dimmed : ""}`}
                    style={{ background: SCAN_STATE_COLOR[c.state] }}
                    data-state={c.state}
                    title={rangeInfo}
                    onMouseEnter={() => setHover(rangeInfo)}
                    onClick={() => setLit((s) => (s === c.state ? null : c.state))}
                  />
                );
              })}
            </div>
          </div>
          <div className={styles.legend}>
            {SCAN_LEGEND.map(({ state, key }) => (
              <button
                key={state}
                type="button"
                className={styles.legendItem}
                aria-pressed={lit === state}
                onClick={() => setLit((s) => (s === state ? null : state))}
              >
                <span className={styles.legendDot} style={{ background: SCAN_STATE_COLOR[state] }} />
                {t(key)}
              </button>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
};

export default SyncCard;
