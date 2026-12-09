import { Download, LockKeyhole, ShieldAlert } from "lucide-react";
import type { FormEvent } from "react";
import type {
  HiddenVaultItem,
  RecoveryAnswers,
  VaultCredential,
  VaultCredentialDraft,
} from "../domain/vault";
import { VaultCredentialsSection } from "./VaultCredentialsSection";
import { VaultHiddenItemsSection, type HiddenSelection } from "./VaultHiddenItemsSection";
import { VaultSecuritySection } from "./VaultSecuritySection";

export function VaultView({
  credentials,
  hiddenItems,
  draft,
  editingCredentialId,
  revealedCredentialIds,
  pendingHide,
  working,
  recoveryConfigured,
  securityPassword,
  recoveryAnswers,
  showMasterPasswordBackup,
  onSecurityPasswordChange,
  onRecoveryAnswerChange,
  onUpdateRecovery,
  onSaveMasterPasswordBackup,
  onDismissMasterPasswordBackup,
  onLock,
  onAddCredential,
  onEditCredential,
  onDeleteCredential,
  onCredentialChange,
  onCredentialSubmit,
  onCancelCredential,
  onTogglePassword,
  onPickItem,
  onCancelHide,
  onConfirmHide,
  onUnhide,
}: {
  credentials: VaultCredential[];
  hiddenItems: HiddenVaultItem[];
  draft: VaultCredentialDraft;
  editingCredentialId: string | null;
  revealedCredentialIds: string[];
  pendingHide: HiddenSelection | null;
  working: boolean;
  recoveryConfigured: boolean;
  securityPassword: string;
  recoveryAnswers: RecoveryAnswers;
  showMasterPasswordBackup: boolean;
  onSecurityPasswordChange: (value: string) => void;
  onRecoveryAnswerChange: (field: keyof RecoveryAnswers, value: string) => void;
  onUpdateRecovery: (event: FormEvent<HTMLFormElement>) => void;
  onSaveMasterPasswordBackup: () => void;
  onDismissMasterPasswordBackup: () => void;
  onLock: () => void;
  onAddCredential: () => void;
  onEditCredential: (credential: VaultCredential) => void;
  onDeleteCredential: (credential: VaultCredential) => void;
  onCredentialChange: (field: keyof VaultCredentialDraft, value: string) => void;
  onCredentialSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancelCredential: () => void;
  onTogglePassword: (id: string) => void;
  onPickItem: (kind: "file" | "folder") => void;
  onCancelHide: () => void;
  onConfirmHide: () => void;
  onUnhide: (item: HiddenVaultItem) => void;
}) {
  return (
    <div className="space-y-5">
      {showMasterPasswordBackup && (
        <VaultPasswordBackupPrompt
          onDismiss={onDismissMasterPasswordBackup}
          onSave={onSaveMasterPasswordBackup}
          working={working}
        />
      )}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex items-start gap-3">
          <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
            <LockKeyhole size={18} />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Vault unlocked</h2>
            <p className="mt-1 text-xs text-slate-500">Vault items are encrypted with a randomly generated data key.</p>
          </div>
        </div>
        <button
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          disabled={working}
          onClick={onLock}
          type="button"
        >
          <LockKeyhole size={14} /> Lock Vault
        </button>
      </section>

      <VaultSecuritySection
        answers={recoveryAnswers}
        onAnswerChange={onRecoveryAnswerChange}
        onPasswordChange={onSecurityPasswordChange}
        onSubmit={onUpdateRecovery}
        password={securityPassword}
        recoveryConfigured={recoveryConfigured}
        working={working}
      />
      <VaultCredentialsSection
        credentials={credentials}
        draft={draft}
        editingCredentialId={editingCredentialId}
        onAddCredential={onAddCredential}
        onCancel={onCancelCredential}
        onChange={onCredentialChange}
        onDeleteCredential={onDeleteCredential}
        onEditCredential={onEditCredential}
        onSubmit={onCredentialSubmit}
        onTogglePassword={onTogglePassword}
        revealedCredentialIds={revealedCredentialIds}
        working={working}
      />
      <VaultHiddenItemsSection
        items={hiddenItems}
        onCancelHide={onCancelHide}
        onConfirmHide={onConfirmHide}
        onPickItem={onPickItem}
        onUnhide={onUnhide}
        pendingHide={pendingHide}
        working={working}
      />
    </div>
  );
}

export function VaultPasswordBackupPrompt({
  onDismiss,
  onSave,
  working,
}: {
  onDismiss: () => void;
  onSave: () => void;
  working: boolean;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <section
        aria-labelledby="vault-password-backup-title"
        aria-modal="true"
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl sm:p-6"
        role="dialog"
      >
        <div className="flex size-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
          <ShieldAlert size={20} />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-slate-900" id="vault-password-backup-title">
          Save your master password
        </h2>
        <p className="mt-2 text-sm leading-5 text-slate-600">
          You cannot recover a forgotten master password. Save a backup now if you need one.
        </p>
        <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2.5 text-xs leading-5 text-rose-800">
          The .txt file is unencrypted. Anyone who can read it can unlock your Vault. Store it somewhere secure.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button
            className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            disabled={working}
            onClick={onDismiss}
            type="button"
          >
            Dismiss without saving
          </button>
          <button
            className="inline-flex items-center gap-2 rounded-xl bg-black px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
            disabled={working}
            onClick={onSave}
            type="button"
          >
            <Download size={14} /> {working ? "Saving…" : "Save plain-text .txt"}
          </button>
        </div>
      </section>
    </div>
  );
}
