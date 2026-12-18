import React, { useContext } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowRightIcon, KeyRoundIcon } from "lucide-react";
import { ContextApp } from "../../../context/ContextAppState";
import { useI18n } from "../../../i18n/i18n";
import routes from "../../../constants/routes.json";
import Icon from "../../ui/Icon";
import styles from "../Dashboard.module.css";

/**
 * A wallet created in this app whose seed was never written down and checked.
 * Wallets restored from a seed, and those from before the check existed, are
 * not asked.
 */
const SeedBackupNotice = () => {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { currentWallet, readOnly } = useContext(ContextApp);

  if (readOnly || currentWallet?.backedUp !== false) return null;

  return (
    <div className={`${styles.seedStrip} zeno-glass-warning`} role="status">
      <span className={styles.noticeBody}>
        <span className={styles.seedIconLens} aria-hidden="true">
          <Icon icon={KeyRoundIcon} size="sm" />
        </span>
        <span className={styles.noticeText}>
          <strong className={styles.seedTitle}>{t("seedbackup.notice-title")}</strong>
          <span className={styles.noticeSub}>{t("seedbackup.notice-text")}</span>
        </span>
      </span>
      <span className={styles.noticeActions}>
        <button type="button" className={styles.seedAction} onClick={() => navigate(routes.SEEDBACKUP)}>
          <span>{t("seedbackup.notice-button")}</span>
          <Icon icon={ArrowRightIcon} size="sm" />
        </button>
      </span>
    </div>
  );
};

export default SeedBackupNotice;
