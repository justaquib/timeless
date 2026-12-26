import { AlertCircle, LoaderCircle } from "lucide-react";
import type { FormEvent } from "react";
import type { AiProvider } from "../domain/ai";

interface AiSettingsViewProps {
  apiKey: string;
  baseUrl: string;
  error: string | null;
  fallbackModel: string;
  isConfigured: boolean;
  isLoading: boolean;
  isSaving: boolean;
  isTauri: boolean;
  primaryModel: string;
  provider: AiProvider;
  onApiKeyChange: (value: string) => void;
  onBaseUrlChange: (value: string) => void;
  onFallbackModelChange: (value: string) => void;
  onPrimaryModelChange: (value: string) => void;
  onProviderChange: (provider: AiProvider) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}

export function AiSettingsView({
  apiKey,
  baseUrl,
  error,
  fallbackModel,
  isConfigured,
  isLoading,
  isSaving,
  isTauri,
  primaryModel,
  provider,
  onApiKeyChange,
  onBaseUrlChange,
  onFallbackModelChange,
  onPrimaryModelChange,
  onProviderChange,
  onSubmit,
}: AiSettingsViewProps) {
  const inputClass =
    "mt-2 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-gray-500 focus:ring-4 focus:ring-gray-200 disabled:cursor-not-allowed disabled:bg-slate-50";
  const requiresKey = provider !== "ollama";

  return (
    <section className="mt-6 border-t border-slate-100 pt-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">AI customization</h3>
          <p className="mt-1 text-xs leading-5 text-slate-500">
            Tailor mail bodies to a job description with your chosen AI provider.
          </p>
        </div>
        {isConfigured && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
            Provider configured
          </span>
        )}
      </div>

      {!isTauri && (
        <p className="mt-4 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm leading-6 text-amber-800">
          <AlertCircle className="mt-0.5 shrink-0" size={17} />
          AI settings are stored in the desktop app's local database. Open this screen in the Tauri app.
        </p>
      )}

      <form className="mt-4 space-y-4" onSubmit={onSubmit}>
        <label className="block text-xs font-semibold text-slate-600">
          AI provider
          <select
            className={inputClass}
            disabled={!isTauri || isSaving || isLoading}
            onChange={(event) => onProviderChange(event.target.value as AiProvider)}
            value={provider}
          >
            <option value="ollama">Ollama (local · no API key)</option>
            <option value="openai">OpenAI-compatible</option>
            <option value="gemini">Google Gemini</option>
          </select>
        </label>

        <label className="block text-xs font-semibold text-slate-600">
          API key
          <input
            autoComplete="new-password"
            className={inputClass}
            disabled={!isTauri || isSaving || isLoading}
            onChange={(event) => onApiKeyChange(event.target.value)}
            placeholder={
              provider === "ollama"
                ? "Not required for Ollama"
                : isConfigured
                  ? "Enter a new key to replace it"
                  : `Paste your ${provider === "gemini" ? "Gemini" : "OpenAI"} API key`
            }
            type="password"
            value={apiKey}
          />
          <p className="text-[10px] leading-4 text-slate-400">
            {provider === "ollama"
              ? "Ollama runs locally and does not need an API key."
              : `Required for ${provider === "gemini" ? "Gemini" : "OpenAI-compatible"} models.`}
          </p>
        </label>

        <label className="block text-xs font-semibold text-slate-600">
          Base URL
          <input
            className={inputClass}
            disabled={!isTauri || isSaving || isLoading}
            onChange={(event) => onBaseUrlChange(event.target.value)}
            placeholder={
              provider === "ollama" ? "http://localhost:11434" : "https://api.openai.com/v1"
            }
            value={baseUrl}
          />
        </label>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-xs font-semibold text-slate-600">
            Primary model
            <input
              className={inputClass}
              disabled={!isTauri || isSaving || isLoading}
              onChange={(event) => onPrimaryModelChange(event.target.value)}
              value={primaryModel}
            />
          </label>
          <label className="block text-xs font-semibold text-slate-600">
            Fallback model
            <input
              className={inputClass}
              disabled={!isTauri || isSaving || isLoading}
              onChange={(event) => onFallbackModelChange(event.target.value)}
              placeholder="Same as primary if left blank"
              value={fallbackModel}
            />
          </label>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[11px] leading-5 text-slate-400">
            The API key is encrypted and stored locally on this device.
          </p>
          <button
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-gray-900 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
            disabled={
              !isTauri ||
              isSaving ||
              isLoading ||
              (requiresKey && !apiKey.trim() && !isConfigured)
            }
            type="submit"
          >
            {isSaving && <LoaderCircle className="animate-spin" size={16} />}
            {isSaving ? "Saving..." : "Save AI settings"}
          </button>
        </div>

        {error && (
          <p className="text-xs leading-5 text-rose-600" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}