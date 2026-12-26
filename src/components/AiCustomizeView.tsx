import { LoaderCircle, Sparkles, X } from "lucide-react";
import { useEffect, useState } from "react";

export interface AiCustomizeLabels {
  intro: string;
  context: string;
  actionLabel: string;
  actionPendingLabel: string;
  resultHeading: string;
  applyLabel: string;
}

interface AiCustomizeViewProps {
  additionalNotes: string;
  error: string | null;
  isConfigured: boolean;
  isLoadingSettings: boolean;
  isPending: boolean;
  isTauri: boolean;
  jobDescription: string;
  labels: AiCustomizeLabels;
  result: string | null;
  onAdditionalNotesChange: (value: string) => void;
  onApply: (body: string) => void;
  onClose: () => void;
  onJobDescriptionChange: (value: string) => void;
  onOpenSettings: () => void;
  onRegenerate: () => void;
  onSubmit: () => void;
}

export function AiCustomizeView({
  additionalNotes,
  error,
  isConfigured,
  isLoadingSettings,
  isPending,
  isTauri,
  jobDescription,
  labels,
  result,
  onAdditionalNotesChange,
  onApply,
  onClose,
  onJobDescriptionChange,
  onOpenSettings,
  onRegenerate,
  onSubmit,
}: AiCustomizeViewProps) {
  const [editedResult, setEditedResult] = useState("");

  useEffect(() => {
    setEditedResult(result ?? "");
  }, [result]);

  const inputClass =
    "mt-2 w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm leading-6 text-slate-800 outline-none transition placeholder:text-slate-400 focus:border-gray-500 focus:ring-4 focus:ring-gray-200 disabled:cursor-not-allowed disabled:bg-slate-50";
  const canCustomize =
    isConfigured && !isLoadingSettings && !isPending && jobDescription.trim().length > 0;

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4"
      role="dialog"
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-violet-50 text-violet-700">
              <Sparkles size={19} />
            </div>
            <div>
              <h2 className="text-lg font-semibold tracking-tight text-slate-900" id="ai-customize-title">
                Customize with AI
              </h2>
              <p className="mt-1 text-xs leading-5 text-slate-500">
                {labels.intro}
              </p>
            </div>
          </div>
          <button
            aria-label="Close AI customize dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            disabled={isPending}
            onClick={onClose}
            type="button"
          >
            <X size={16} />
          </button>
        </div>

        {!isTauri ? (
          <p className="mt-5 flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm leading-6 text-amber-800">
            <Sparkles className="mt-0.5 shrink-0" size={17} />
            AI customization is available in the desktop app. Open Timeless in Tauri to use it.
          </p>
        ) : !isConfigured && !isLoadingSettings ? (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
            <p className="text-sm font-medium text-slate-800">Configure AI settings</p>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              AI settings are stored securely in the desktop app. Choose a provider and model to
              enable job-description customization.
            </p>
            <button
              className="mt-3 inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              onClick={onOpenSettings}
              type="button"
            >
              Open settings
            </button>
          </div>
        ) : isLoadingSettings ? (
          <p className="mt-5 text-xs leading-5 text-slate-500">Loading AI settings...</p>
        ) : (
          <>
            <p className="mt-4 text-xs leading-5 text-slate-500">{labels.context}</p>
            <form
              className="mt-4 space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                onSubmit();
              }}
            >
              <label className="block text-xs font-semibold text-slate-600">
                Job description
                <textarea
                  className={inputClass}
                  disabled={isPending}
                  onChange={(event) => onJobDescriptionChange(event.target.value)}
                  placeholder="Paste the job description, requirements, and company details here."
                  rows={7}
                  value={jobDescription}
                />
              </label>
              <label className="block text-xs font-semibold text-slate-600">
                Additional notes (optional)
                <textarea
                  className={inputClass}
                  disabled={isPending}
                  onChange={(event) => onAdditionalNotesChange(event.target.value)}
                  placeholder="Tone, length, or anything else the AI should know."
                  rows={3}
                  value={additionalNotes}
                />
              </label>

              {error && (
                <p className="text-xs leading-5 text-rose-600" role="alert">
                  {error}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={isPending}
                  onClick={onClose}
                  type="button"
                >
                  Cancel
                </button>
                <button
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-gray-900 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                  disabled={!canCustomize}
                  type="submit"
                >
                  {isPending && <LoaderCircle className="animate-spin" size={16} />}
                  {isPending ? labels.actionPendingLabel : labels.actionLabel}
                </button>
              </div>
            </form>

            {result && (
              <div className="mt-6 border-t border-slate-100 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{labels.resultHeading}</h3>
                    <p className="mt-1 text-xs leading-5 text-slate-500">
                      Review and edit before applying.
                    </p>
                  </div>
                  <button
                    className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={isPending}
                    onClick={onRegenerate}
                    type="button"
                  >
                    Regenerate
                  </button>
                </div>
                <textarea
                  className="mt-3 min-h-64 w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 font-mono text-xs leading-5 text-slate-800 outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200 disabled:cursor-not-allowed disabled:bg-slate-50"
                  disabled={isPending}
                  onChange={(event) => setEditedResult(event.target.value)}
                  value={editedResult}
                />
                <div className="mt-3 flex justify-end">
                  <button
                    className="inline-flex items-center justify-center rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-gray-900 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
                    disabled={!editedResult.trim() || isPending}
                    onClick={() => onApply(editedResult)}
                    type="button"
                  >
                    {labels.applyLabel}
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
