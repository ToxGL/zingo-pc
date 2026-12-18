import React, { useState } from "react";
import { WalletType } from "../appstate";
import { useI18n } from "../../i18n/i18n";
import { isZnsAlias } from "../../utils/zns";
import { Modal } from "../ui/Modal";
import Button from "../ui/Button";
import TextField from "../ui/TextField";

type RenameWalletModalProps = {
  wallet: WalletType;
  onClose: () => void;
  onSave: (alias: string) => Promise<void>;
};

/** A new name for a wallet in the list, open or not. */
const RenameWalletModal = ({ wallet, onClose, onSave }: RenameWalletModalProps) => {
  const { t } = useI18n();
  const [alias, setAlias] = useState<string>(wallet.alias);
  const [saving, setSaving] = useState<boolean>(false);
  const next = alias.trim();
  const ready = next.length > 0 && next !== wallet.alias && !saving;
  const recognizedZns = isZnsAlias(next);

  const save = async () => {
    if (!ready) return;
    setSaving(true);
    await onSave(next);
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={t("wallets.rename-title")}
      footer={
        <>
          <Button variant="quiet" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button variant="primary" disabled={!ready} busy={saving} onClick={save}>
            {t("wallets.rename-save")}
          </Button>
        </>
      }
    >
      <TextField
        label={t("wallets.rename-label")}
        value={alias}
        tone={recognizedZns ? "valid" : "neutral"}
        help={
          recognizedZns
            ? t("wallets.rename-zns-hint", {
                defaultValue: "Recognized as a ZNS name — this wallet will display a ZNS badge.",
              })
            : undefined
        }
        onChange={(e) => setAlias(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && save()}
        autoFocus
      />
    </Modal>
  );
};

export default RenameWalletModal;
