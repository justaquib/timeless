import { EyeOff, File, Folder, ShieldAlert, UnlockKeyhole } from "lucide-react";
import type { HiddenVaultItem } from "../domain/vault";

export type HiddenSelection = { path: string; kind: "file" | "folder" };

export function VaultHiddenItemsSection({
  items,
  pendingHide,
  working,
  onPickItem,
  onCancelHide,
  onConfirmHide,
  onUnhide,
}: {
  items: HiddenVaultItem[];
  pendingHide: HiddenSelection | null;
  working: boolean;
  onPickItem: (kind: "file" | "folder") => void;
  onCancelHide: () => void;
  onConfirmHide: () => void;
  onUnhide: (item: HiddenVaultItem) => void;
}) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Hidden files and folders</h2>
          <p className="mt-1 text-xs text-slate-500">Contents are encrypted with your Vault key while hidden.</p>
        </div>
        <div className="flex gap-2">
          <button
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            disabled={working}
            onClick={() => onPickItem("file")}
            type="button"
          >
            <File size={14} /> Hide file
          </button>
          <button
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            disabled={working}
            onClick={() => onPickItem("folder")}
            type="button"
          >
            <Folder size={14} /> Hide folder
          </button>
        </div>
      </div>
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs leading-5 text-amber-800">
        <div className="flex items-start gap-2">
          <ShieldAlert className="mt-0.5 shrink-0" size={15} />
          <p>File contents are encrypted while hidden, but filenames and folder structure remain visible. Restoring decrypts contents; the filesystem may retain recoverable old blocks.</p>
        </div>
      </div>
      {items.length ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="divide-y divide-slate-100">
            {items.map((item) => (
              <div className="flex flex-wrap items-center gap-3 px-4 py-3" key={item.id}>
                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-900">
                  {item.kind === "folder" ? <Folder size={16} /> : <File size={16} />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-800">{item.name}</p>
                  <p className="break-all text-[10px] text-slate-500">{item.originalPath}</p>
                </div>
                <button
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  disabled={working}
                  onClick={() => onUnhide(item)}
                  type="button"
                >
                  <UnlockKeyhole size={14} /> {item.wasHidden ? "Remove from Vault" : "Restore"}
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-7 text-center text-xs text-slate-500">
          No files or folders are hidden by the Vault.
        </div>
      )}

      {pendingHide && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/50 p-4" role="presentation">
          <section
            aria-labelledby="hide-confirm-title"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-xl"
            role="dialog"
          >
            <div className="flex items-start gap-3">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
                <ShieldAlert size={18} />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-slate-900" id="hide-confirm-title">
                  Hide this {pendingHide.kind}?
                </h2>
                <p className="mt-1 break-all text-xs leading-5 text-slate-600">{pendingHide.path}</p>
                <p className="mt-2 text-xs leading-5 text-amber-700">
                  The Vault encrypts file contents before replacing the hidden item and needs temporary free space. Filenames and folder structure remain visible; restore through the Vault before opening it.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                className="rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100"
                disabled={working}
                onClick={onCancelHide}
                type="button"
              >
                Cancel
              </button>
              <button
                className="inline-flex items-center gap-1.5 rounded-lg bg-black px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-50"
                disabled={working}
                onClick={onConfirmHide}
                type="button"
              >
                <EyeOff size={14} /> {working ? "Hiding…" : "Hide item"}
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
