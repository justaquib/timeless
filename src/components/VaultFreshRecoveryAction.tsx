import { AlertTriangle, Trash2 } from "lucide-react";

export function VaultFreshRecoveryAction({
  disabled,
  onRecover,
}: {
  disabled: boolean;
  onRecover: () => void;
}) {
  return (
    <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 dark:border-rose-900/60 dark:bg-rose-950/20">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-rose-800 dark:text-rose-300">
        <AlertTriangle size={14} /> Destructive recovery option
      </p>
      <p className="mt-1 text-[11px] leading-5 text-rose-800 dark:text-rose-200">
        This permanently erases Vault credentials, hidden-item records, and keys. Hidden encrypted files and separately saved plain-text password backups may remain on disk because their locations are not available to this locked Vault.
      </p>
      <button
        className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-rose-800 underline-offset-2 hover:underline disabled:opacity-50 dark:text-rose-300"
        disabled={disabled}
        onClick={onRecover}
        type="button"
      >
        <Trash2 size={14} /> Recover with Fresh Vault
      </button>
    </div>
  );
}
