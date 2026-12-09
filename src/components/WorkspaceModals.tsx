import type { MailSendQuota, PublicSmtpSettings, Recipient } from "../domain/mailer";
import { ConfirmSendModal } from "./ConfirmSendModal";
import { RecipientPickerModal } from "./RecipientPickerModal";
import { SettingsModal } from "./SettingsModal";

export function WorkspaceModals({
  currentSettings,
  settingsOpen,
  sending,
  onCloseSettings,
  audience,
  selectedIds,
  pickerOpen,
  onClosePicker,
  onToggleRecipient,
  onClearSelection,
  onManageContacts,
  confirmOpen,
  count,
  ccCount,
  bccCount,
  mailQuota,
  onCloseConfirm,
  onConfirm,
}: {
  currentSettings?: PublicSmtpSettings | null;
  settingsOpen: boolean;
  sending: boolean;
  onCloseSettings: () => void;
  audience: Recipient[];
  selectedIds: string[];
  pickerOpen: boolean;
  onClosePicker: () => void;
  onToggleRecipient: (id: string) => void;
  onClearSelection: () => void;
  onManageContacts: () => void;
  confirmOpen: boolean;
  count: number;
  ccCount: number;
  bccCount: number;
  mailQuota?: MailSendQuota | null;
  onCloseConfirm: () => void;
  onConfirm: () => void;
}) {
  return (
    <>
      <SettingsModal
        currentSettings={currentSettings}
        onClose={onCloseSettings}
        open={settingsOpen && !sending}
      />
      <RecipientPickerModal
        audience={audience}
        disabled={sending}
        onClearSelection={onClearSelection}
        onClose={onClosePicker}
        onManageContacts={onManageContacts}
        onToggleRecipient={onToggleRecipient}
        open={pickerOpen}
        selectedIds={selectedIds}
      />
      <ConfirmSendModal
        bccCount={bccCount}
        ccCount={ccCount}
        count={count}
        mailQuota={mailQuota}
        onClose={onCloseConfirm}
        onConfirm={onConfirm}
        open={confirmOpen}
      />
    </>
  );
}
