import { Moon, Music2, PenLine, Sun } from "lucide-react";
import { SchedulerSettings } from "./SchedulerSettings";
import {
  MAX_DAILY_RECIPIENT_LIMIT,
  MAX_EMAIL_SIGNATURE_LENGTH,
  MIN_DAILY_RECIPIENT_LIMIT,
  mailProviderOptions,
} from "../domain/preferences";
import type { Appearance, DailyLimits, MailProviderFamily } from "../domain/preferences";

export function PreferencesView({
  appearance,
  dailyLimits,
  splashMusicEnabled,
  emailSignature,
  autoIncludeSignature,
  onAppearanceChange,
  onDailyLimitChange,
  onSplashMusicChange,
  onEmailSignatureChange,
  onAutoIncludeSignatureChange,
  onConfigureScheduler,
}: {
  appearance: Appearance;
  dailyLimits: DailyLimits;
  splashMusicEnabled: boolean;
  emailSignature: string;
  autoIncludeSignature: boolean;
  onAppearanceChange: (appearance: Appearance) => void;
  onDailyLimitChange: (provider: MailProviderFamily, limit: number) => void;
  onSplashMusicChange: (enabled: boolean) => void;
  onEmailSignatureChange: (signature: string) => void;
  onAutoIncludeSignatureChange: (enabled: boolean) => void;
  onConfigureScheduler: (url: string, apiKey: string) => Promise<void>;
}) {
  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-slate-900">Appearance</h2>
        <p className="mt-1 text-xs text-slate-500">Choose the look you prefer across your workspace.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {([
            { value: "light", label: "Light", icon: Sun },
            { value: "dark", label: "Dark", icon: Moon },
          ] as const).map(({ value, label, icon: Icon }) => (
            <button
              aria-pressed={appearance === value}
              className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition ${
                appearance === value
                  ? "border-gray-400 bg-gray-100 text-gray-900"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
              }`}
              key={value}
              onClick={() => onAppearanceChange(value)}
              type="button"
            >
              <Icon size={16} />
              {label} theme
              {appearance === value && (
                <span className="ml-auto text-[10px] font-medium">Selected</span>
              )}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <h2 className="text-sm font-semibold text-slate-900">Daily email limits</h2>
        <p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">
          Set a separate rolling 24-hour limit for each provider family. Every To, Cc, and Bcc recipient counts; Gmail's existing safety cap remains in force.
        </p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {mailProviderOptions.map(({ id, label, description }) => (
            <label
              className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 px-3 py-2.5"
              key={id}
            >
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-slate-800">{label}</span>
                <span className="mt-0.5 block text-[11px] leading-4 text-slate-500">{description}</span>
              </span>
              <input
                aria-label={`${label} daily recipient limit`}
                className="w-24 shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right text-xs font-semibold text-slate-800 outline-none focus:border-gray-500"
                defaultValue={dailyLimits[id]}
                max={MAX_DAILY_RECIPIENT_LIMIT}
                min={MIN_DAILY_RECIPIENT_LIMIT}
                onBlur={(event) => {
                  const value = Number(event.currentTarget.value);
                  if (
                    Number.isInteger(value) &&
                    value >= MIN_DAILY_RECIPIENT_LIMIT &&
                    value <= MAX_DAILY_RECIPIENT_LIMIT
                  ) {
                    onDailyLimitChange(id, value);
                  } else {
                    event.currentTarget.value = String(dailyLimits[id]);
                  }
                }}
                step={1}
                type="number"
              />
            </label>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-slate-400">
          Limits are enforced on this device. Failed delivery attempts still use recipient slots to prevent accidental duplicate sends.
        </p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-black">
            <PenLine size={16} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-slate-900">Email signature</h2>
            <p className="mt-1 text-xs text-slate-500">
              Add a saved sign-off automatically or include it for an individual message in Compose.
            </p>
            <textarea
              className="mt-3 min-h-24 w-full resize-y rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              maxLength={MAX_EMAIL_SIGNATURE_LENGTH}
              onChange={(event) => onEmailSignatureChange(event.currentTarget.value)}
              placeholder={"Best,\nYour name"}
              value={emailSignature}
            />
            <label className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-slate-600">
              <input
                checked={autoIncludeSignature}
                className="size-4 accent-black"
                disabled={!emailSignature.trim()}
                onChange={(event) => onAutoIncludeSignatureChange(event.currentTarget.checked)}
                type="checkbox"
              />
              Automatically add the signature to each email
            </label>
          </div>
        </div>
      </section>

      <section className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-gray-100 text-black">
            <Music2 size={16} />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Splash screen music</h2>
            <p className="mt-1 text-xs text-slate-500">Play the short intro tune when Timeless starts.</p>
          </div>
        </div>
        <label className="inline-flex shrink-0 cursor-pointer items-center gap-2 text-xs font-medium text-slate-600">
          <input
            checked={splashMusicEnabled}
            className="size-4 accent-black"
            onChange={(event) => onSplashMusicChange(event.currentTarget.checked)}
            type="checkbox"
          />
          {splashMusicEnabled ? "On" : "Off"}
        </label>
      </section>

      <SchedulerSettings onConfigure={onConfigureScheduler} />
    </div>
  );
}
