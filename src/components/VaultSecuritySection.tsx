import { KeyRound } from "lucide-react";
import type { FormEvent } from "react";
import type { RecoveryAnswers } from "../domain/vault";
import { RecoveryAnswerFields } from "./RecoveryAnswerFields";

export function VaultSecuritySection({
  recoveryConfigured,
  password,
  answers,
  working,
  onPasswordChange,
  onAnswerChange,
  onSubmit,
}: {
  recoveryConfigured: boolean;
  password: string;
  answers: RecoveryAnswers;
  working: boolean;
  onPasswordChange: (value: string) => void;
  onAnswerChange: (field: keyof RecoveryAnswers, value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="flex items-center gap-2">
        <KeyRound className="text-slate-500" size={16} />
        <h2 className="text-sm font-semibold text-slate-900">Vault security</h2>
      </div>
      <p className="mt-1 text-xs leading-5 text-slate-500">
        {recoveryConfigured
          ? "Replace your recovery answers at any time. Existing answers are never stored or shown."
          : "Set recovery answers now so you can restore access if you forget your master password."}
      </p>
      <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2.5 text-[11px] leading-5 text-amber-800">
        Recovery answers have lower entropy than a strong master password and may be easier to guess. Use private answers you can remember.
      </p>
      <form className="mt-4 grid gap-3 md:grid-cols-2" onSubmit={onSubmit}>
        <label className="block text-xs font-medium text-slate-600">
          Current master password
          <input
            autoComplete="current-password"
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            disabled={working}
            onChange={(event) => onPasswordChange(event.currentTarget.value)}
            required
            type="password"
            value={password}
          />
        </label>
        <div className="md:col-span-2">
          <RecoveryAnswerFields answers={answers} disabled={working} onChange={onAnswerChange} />
        </div>
        <button
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 md:col-span-2 md:justify-self-start"
          disabled={working}
          type="submit"
        >
          <KeyRound size={15} /> {working ? "Updating…" : recoveryConfigured ? "Update recovery answers" : "Set recovery answers"}
        </button>
      </form>
    </section>
  );
}
