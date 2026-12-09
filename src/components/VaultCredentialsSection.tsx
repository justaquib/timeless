import { Eye, EyeOff, KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import type { FormEvent } from "react";
import type { VaultCredential, VaultCredentialDraft } from "../domain/vault";

function CredentialForm({
  draft,
  saving,
  onChange,
  onSubmit,
  onCancel,
}: {
  draft: VaultCredentialDraft;
  saving: boolean;
  onChange: (field: keyof VaultCredentialDraft, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  return (
    <form className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5" onSubmit={onSubmit}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-slate-600">
          Name
          <input
            autoFocus
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            maxLength={256}
            onChange={(event) => onChange("title", event.currentTarget.value)}
            placeholder="e.g. Personal email"
            required
            value={draft.title}
          />
        </label>
        <label className="text-xs font-medium text-slate-600">
          Username or email
          <input
            autoComplete="off"
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            maxLength={16_384}
            onChange={(event) => onChange("username", event.currentTarget.value)}
            placeholder="name@example.com"
            value={draft.username}
          />
        </label>
        <label className="text-xs font-medium text-slate-600 sm:col-span-2">
          Password or secret
          <input
            autoComplete="new-password"
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            maxLength={16_384}
            onChange={(event) => onChange("password", event.currentTarget.value)}
            placeholder="Enter the password or secret"
            required
            type="password"
            value={draft.password}
          />
        </label>
        <label className="text-xs font-medium text-slate-600 sm:col-span-2">
          Website (optional)
          <input
            autoComplete="url"
            className="mt-1.5 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            maxLength={16_384}
            onChange={(event) => onChange("website", event.currentTarget.value)}
            placeholder="https://example.com"
            value={draft.website}
          />
        </label>
        <label className="text-xs font-medium text-slate-600 sm:col-span-2">
          Notes (optional)
          <textarea
            className="mt-1.5 min-h-20 w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-800 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            maxLength={16_384}
            onChange={(event) => onChange("notes", event.currentTarget.value)}
            placeholder="Add a private note"
            value={draft.notes}
          />
        </label>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button
          className="rounded-lg px-3 py-2 text-xs font-medium text-slate-500 hover:bg-slate-100"
          disabled={saving}
          onClick={onCancel}
          type="button"
        >
          Cancel
        </button>
        <button
          className="rounded-lg bg-black px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
          disabled={saving}
          type="submit"
        >
          {saving ? "Saving…" : "Save credential"}
        </button>
      </div>
    </form>
  );
}

function PasswordField({
  credential,
  revealed,
  onToggle,
}: {
  credential: VaultCredential;
  revealed: boolean;
  onToggle: (id: string) => void;
}) {
  return (
    <div className="mt-3 flex items-center gap-2">
      <code className="min-w-0 flex-1 truncate rounded-lg bg-slate-50 px-2.5 py-2 text-xs text-slate-700">
        {revealed ? credential.password : "••••••••••••"}
      </code>
      <button
        aria-label={revealed ? `Hide password for ${credential.title}` : `Reveal password for ${credential.title}`}
        aria-pressed={revealed}
        className="rounded-lg p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
        onClick={() => onToggle(credential.id)}
        type="button"
      >
        {revealed ? <EyeOff size={15} /> : <Eye size={15} />}
      </button>
    </div>
  );
}

export function VaultCredentialsSection({
  credentials,
  draft,
  editingCredentialId,
  revealedCredentialIds,
  working,
  onAddCredential,
  onEditCredential,
  onDeleteCredential,
  onChange,
  onSubmit,
  onCancel,
  onTogglePassword,
}: {
  credentials: VaultCredential[];
  draft: VaultCredentialDraft;
  editingCredentialId: string | null;
  revealedCredentialIds: string[];
  working: boolean;
  onAddCredential: () => void;
  onEditCredential: (credential: VaultCredential) => void;
  onDeleteCredential: (credential: VaultCredential) => void;
  onChange: (field: keyof VaultCredentialDraft, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
  onTogglePassword: (id: string) => void;
}) {
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Credentials</h2>
          <p className="mt-1 text-xs text-slate-500">Passwords are hidden until you reveal them.</p>
        </div>
        {editingCredentialId === null && (
          <button
            className="inline-flex items-center gap-2 rounded-xl bg-black px-3.5 py-2.5 text-xs font-semibold text-white"
            onClick={onAddCredential}
            type="button"
          >
            <Plus size={15} /> Add credential
          </button>
        )}
      </div>
      {editingCredentialId !== null && (
        <CredentialForm
          draft={draft}
          onCancel={onCancel}
          onChange={onChange}
          onSubmit={onSubmit}
          saving={working}
        />
      )}
      {credentials.length ? (
        <div className="grid gap-3 md:grid-cols-2">
          {credentials.map((credential) => (
            <article className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" key={credential.id}>
              <div className="flex items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-900">
                  <KeyRound size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="truncate text-sm font-semibold text-slate-900">{credential.title}</h3>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {credential.username || credential.website || "Private credential"}
                  </p>
                </div>
                <button
                  aria-label={`Edit ${credential.title}`}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100"
                  disabled={working}
                  onClick={() => onEditCredential(credential)}
                  type="button"
                >
                  <Pencil size={14} />
                </button>
                <button
                  aria-label={`Delete ${credential.title}`}
                  className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  disabled={working}
                  onClick={() => onDeleteCredential(credential)}
                  type="button"
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <PasswordField
                credential={credential}
                onToggle={onTogglePassword}
                revealed={revealedCredentialIds.includes(credential.id)}
              />
              {credential.website && <p className="mt-2 truncate text-[11px] text-slate-500">{credential.website}</p>}
              {credential.notes && (
                <p className="mt-2 whitespace-pre-wrap text-xs leading-5 text-slate-600">{credential.notes}</p>
              )}
            </article>
          ))}
        </div>
      ) : editingCredentialId === null ? (
        <div className="rounded-2xl border border-dashed border-slate-200 bg-white px-5 py-9 text-center">
          <KeyRound className="mx-auto text-slate-400" size={22} />
          <p className="mt-3 text-sm font-semibold text-slate-800">No credentials yet</p>
          <p className="mt-1 text-xs text-slate-500">Add a password or other private secret to get started.</p>
        </div>
      ) : null}
    </section>
  );
}
