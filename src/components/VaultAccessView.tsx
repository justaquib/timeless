import { ArrowLeft, Eye, EyeOff, KeyRound, LockKeyhole, Sparkles, UnlockKeyhole } from "lucide-react";
import { useState } from "react";
import type { FormEvent } from "react";
import type {
  RecoveryAnswers,
  VaultPasswordStrength,
  VaultStatus,
} from "../domain/vault";
import { RecoveryAnswerFields } from "./RecoveryAnswerFields";
import { VaultFreshRecoveryAction } from "./VaultFreshRecoveryAction";

export type VaultAccessMode = "authenticate" | "recoveryAnswers" | "newPassword";

export function VaultAccessView({
  status,
  mode,
  password,
  passwordConfirmation,
  answers,
  newPassword,
  newPasswordConfirmation,
  passwordStrength,
  working,
  onPasswordChange,
  onPasswordConfirmationChange,
  onAnswerChange,
  onNewPasswordChange,
  onNewPasswordConfirmationChange,
  onAuthenticate,
  onSubmitRecovery,
  onCompleteRecovery,
  onStartRecovery,
  onCancelRecovery,
  onSuggestPassword,
  failedAttempts,
  lockoutRemainingMilliseconds,
  onFreshVault,
}: {
  status: VaultStatus;
  mode: VaultAccessMode;
  password: string;
  passwordConfirmation: string;
  answers: RecoveryAnswers;
  newPassword: string;
  newPasswordConfirmation: string;
  passwordStrength: VaultPasswordStrength | null;
  working: boolean;
  onPasswordChange: (value: string) => void;
  onPasswordConfirmationChange: (value: string) => void;
  onAnswerChange: (field: keyof RecoveryAnswers, value: string) => void;
  onNewPasswordChange: (value: string) => void;
  onNewPasswordConfirmationChange: (value: string) => void;
  onAuthenticate: (event: FormEvent<HTMLFormElement>) => void;
  onSubmitRecovery: (event: FormEvent<HTMLFormElement>) => void;
  onCompleteRecovery: (event: FormEvent<HTMLFormElement>) => void;
  onStartRecovery: () => void;
  onCancelRecovery: () => void;
  onSuggestPassword: () => void;
  failedAttempts: number;
  lockoutRemainingMilliseconds: number;
  onFreshVault: () => void;
}) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  const creating = !status.configured;

  if (mode === "recoveryAnswers") {
    return (
      <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex size-11 items-center justify-center rounded-xl bg-amber-100 text-amber-800">
          <UnlockKeyhole size={20} />
        </div>
        <h2 className="mt-4 text-lg font-semibold tracking-tight text-slate-900">Recover your Vault</h2>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          Answer all three questions to unlock the existing encryption key. Answers are normalized the same way they were during setup.
        </p>
        <SecurityQuestionNotice />
        <p
          aria-live="polite"
          className={`mt-3 rounded-xl px-3 py-2.5 text-[11px] leading-5 ${
            lockoutRemainingMilliseconds > 0
              ? "bg-rose-50 text-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
              : "bg-slate-50 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
          }`}
        >
          {lockoutRemainingMilliseconds > 0
            ? `Recovery is locked. Try again in ${formatLockoutRemaining(lockoutRemainingMilliseconds)}.`
            : `${failedAttempts} failed ${failedAttempts === 1 ? "attempt" : "attempts"}. Lockout periods increase after repeated failed recovery answers.`}
        </p>
        <form className="mt-4 space-y-3" onSubmit={onSubmitRecovery}>
          <RecoveryAnswerFields answers={answers} disabled={working} onChange={onAnswerChange} />
          <button
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            disabled={working || lockoutRemainingMilliseconds > 0}
            type="submit"
          >
            <UnlockKeyhole size={16} /> {working ? "Verifying…" : "Verify answers"}
          </button>
        </form>
        <VaultFreshRecoveryAction disabled={working} onRecover={onFreshVault} />
        <button
          className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          disabled={working}
          onClick={onCancelRecovery}
          type="button"
        >
          <ArrowLeft size={14} /> Back to unlock
        </button>
      </section>
    );
  }

  if (mode === "newPassword") {
    return (
      <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex size-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
          <KeyRound size={20} />
        </div>
        <h2 className="mt-4 text-lg font-semibold tracking-tight text-slate-900">Set a new master password</h2>
        <p className="mt-1 text-xs leading-5 text-slate-500">
          Recovery verified. Your existing encrypted Vault items will remain intact while the key is re-wrapped.
        </p>
        <SecurityQuestionNotice />
        <form className="mt-4 space-y-3" onSubmit={onCompleteRecovery}>
          <PasswordFields
            confirmation={newPasswordConfirmation}
            confirmationLabel="Confirm new master password"
            disabled={working}
            onChange={onNewPasswordChange}
            onConfirmationChange={onNewPasswordConfirmationChange}
            onSuggest={onSuggestPassword}
            password={newPassword}
            passwordVisible={passwordVisible}
            setPasswordVisible={setPasswordVisible}
            autoComplete="new-password"
            showStrength
          />
          <PasswordStrengthMeter strength={passwordStrength} />
          <button
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            disabled={working || newPassword !== newPasswordConfirmation}
            type="submit"
          >
            <KeyRound size={16} /> {working ? "Updating…" : "Set new password"}
          </button>
        </form>
        <VaultFreshRecoveryAction disabled={working} onRecover={onFreshVault} />
        <button
          className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900"
          disabled={working}
          onClick={onCancelRecovery}
          type="button"
        >
          <ArrowLeft size={14} /> Cancel recovery
        </button>
      </section>
    );
  }

  const needsRecoveryAnswers = creating || status.migrationRequired;
  return (
    <section className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex size-11 items-center justify-center rounded-xl bg-gray-100 text-gray-900">
        {creating ? <KeyRound size={20} /> : <LockKeyhole size={20} />}
      </div>
      <h2 className="mt-4 text-lg font-semibold tracking-tight text-slate-900">
        {creating ? "Create your Vault" : "Unlock your Vault"}
      </h2>
      <p className="mt-1 text-xs leading-5 text-slate-500">
        {creating
          ? "Choose a master password to encrypt your saved credentials. It must be at least 12 characters."
          : "Enter your master password to access your saved credentials and hidden items."}
      </p>
      {status.migrationRequired && (
        <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-800">
          This older Vault must be opened with its current master password to migrate its existing encrypted data and set up recovery. If that password has already been forgotten, this version cannot recover the old Vault.
        </p>
      )}
      <form className="mt-5 space-y-3" onSubmit={onAuthenticate}>
        <PasswordFields
          confirmation={passwordConfirmation}
          confirmationLabel="Confirm master password"
          disabled={working}
          onChange={onPasswordChange}
          onConfirmationChange={onPasswordConfirmationChange}
          onSuggest={onSuggestPassword}
          password={password}
          passwordVisible={passwordVisible}
          setPasswordVisible={setPasswordVisible}
          autoComplete={creating ? "new-password" : "current-password"}
          showConfirmation={creating}
          showStrength={creating}
        />
        {needsRecoveryAnswers && (
          <>
            <RecoveryAnswerFields answers={answers} disabled={working} onChange={onAnswerChange} />
            <SecurityQuestionNotice />
          </>
        )}
        {creating && <PasswordStrengthMeter strength={passwordStrength} />}
        <button
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          disabled={
            working
            || (creating && password !== passwordConfirmation)
          }
          type="submit"
        >
          {creating ? <KeyRound size={16} /> : <UnlockKeyhole size={16} />}
          {working ? "Working…" : creating ? "Create Vault" : status.migrationRequired ? "Migrate and unlock" : "Unlock Vault"}
        </button>
      </form>
      {!creating && status.recoveryConfigured && (
        <button
          className="mt-4 text-xs font-semibold text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
          disabled={working}
          onClick={onStartRecovery}
          type="button"
        >
          Forgot Master Password / Recover Vault
        </button>
      )}
      {!creating && <VaultFreshRecoveryAction disabled={working} onRecover={onFreshVault} />}
      {!creating && !status.recoveryConfigured && !status.migrationRequired && (
        <p className="mt-4 text-xs text-amber-700">
          Recovery answers are not configured. After unlocking, add them in Vault security settings.
        </p>
      )}
      <p className="mt-4 rounded-xl bg-amber-50 px-3 py-2.5 text-[11px] leading-5 text-amber-800">
        A forgotten master password cannot be recovered without configured recovery answers. Hidden file contents are encrypted while stored; filenames and folder structure remain visible.
      </p>
    </section>
  );
}

function formatLockoutRemaining(milliseconds: number) {
  const totalSeconds = Math.ceil(milliseconds / 1_000);
  const days = Math.floor(totalSeconds / 86_400);
  const hours = Math.floor((totalSeconds % 86_400) / 3_600);
  const minutes = Math.floor((totalSeconds % 3_600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function PasswordFields({
  password,
  confirmation,
  confirmationLabel,
  disabled,
  onChange,
  onConfirmationChange,
  onSuggest,
  passwordVisible,
  setPasswordVisible,
  autoComplete,
  showConfirmation = true,
  showStrength = false,
}: {
  password: string;
  confirmation: string;
  confirmationLabel: string;
  disabled: boolean;
  onChange: (value: string) => void;
  onConfirmationChange: (value: string) => void;
  onSuggest: () => void;
  passwordVisible: boolean;
  setPasswordVisible: (visible: boolean) => void;
  autoComplete: "new-password" | "current-password";
  showConfirmation?: boolean;
  showStrength?: boolean;
}) {
  return (
    <>
      <label className="block text-xs font-medium text-slate-600">
        <span className="flex items-center justify-between">
          Master password
          {showStrength && (
            <button
              aria-pressed={passwordVisible}
              aria-label={passwordVisible ? "Hide password" : "Show password"}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800"
              onClick={() => setPasswordVisible(!passwordVisible)}
              type="button"
            >
              {passwordVisible ? <EyeOff size={14} /> : <Eye size={14} />}
              {passwordVisible ? "Hide" : "Show"}
            </button>
          )}
        </span>
        <input
          autoComplete={autoComplete}
          className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
          disabled={disabled}
          minLength={showConfirmation ? 12 : undefined}
          onChange={(event) => onChange(event.currentTarget.value)}
          required
          type={showStrength && passwordVisible ? "text" : "password"}
          value={password}
        />
      </label>
      {showConfirmation && (
        <label className="block text-xs font-medium text-slate-600">
          {confirmationLabel}
          <input
            autoComplete="new-password"
            className="mt-1.5 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none focus:border-gray-500 focus:ring-2 focus:ring-gray-200"
            disabled={disabled}
            onChange={(event) => onConfirmationChange(event.currentTarget.value)}
            required
            type={passwordVisible ? "text" : "password"}
            value={confirmation}
          />
        </label>
      )}
      {showStrength && (
        <button
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-black disabled:opacity-50"
          disabled={disabled}
          onClick={() => {
            onSuggest();
            setPasswordVisible(true);
          }}
          type="button"
        >
          <Sparkles size={14} /> Suggest a strong password
        </button>
      )}
    </>
  );
}

function PasswordStrengthMeter({ strength }: { strength: VaultPasswordStrength | null }) {
  const level = strength === "strong" ? 3 : strength === "fair" ? 2 : strength ? 1 : 0;
  const color = strength === "strong" ? "bg-emerald-500" : strength === "fair" ? "bg-amber-500" : "bg-rose-500";
  const textColor = strength === "strong" ? "text-emerald-700" : strength === "fair" ? "text-amber-700" : "text-rose-700";

  return (
    <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
      <div aria-live="polite" className="flex items-center justify-between text-xs">
        <span className="font-medium text-slate-700">Estimated password strength</span>
        <span className={`font-semibold ${textColor}`}>
          {strength ? strength[0].toUpperCase() + strength.slice(1) : "Not entered"}
        </span>
      </div>
      <div
        aria-label={`Password strength: ${strength ?? "not entered"}`}
        aria-valuemax={3}
        aria-valuemin={0}
        aria-valuenow={level}
        className="flex gap-1"
        role="meter"
      >
        {[0, 1, 2].map((segment) => (
          <span className={`h-1.5 flex-1 rounded-full ${segment < level ? color : "bg-slate-200"}`} key={segment} />
        ))}
      </div>
      <p className="text-[11px] leading-4 text-slate-500">
        Strong means at least 16 characters, 3 character types, and no long repeated runs.
      </p>
    </div>
  );
}

function SecurityQuestionNotice() {
  return (
    <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[11px] leading-5 text-amber-900">
      Recovery answers can restore access if you forget this password, but have lower entropy and are easier to guess. Use memorable, private answers; they are normalized by trimming, collapsing spaces, and lowercasing.
    </p>
  );
}
