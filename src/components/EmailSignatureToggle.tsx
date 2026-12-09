import { PenLine } from "lucide-react";

export function EmailSignatureToggle({
  text,
  included,
  automatic,
  disabled,
  onToggle,
}: {
  text: string;
  included: boolean;
  automatic: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  if (!text.trim()) {
    return <span className="text-[11px] text-slate-400">Set up a signature in Preferences</span>;
  }

  return (
    <button
      aria-pressed={included}
      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
        included ? "bg-gray-100 text-gray-900" : "text-slate-500 hover:bg-slate-50"
      } disabled:cursor-not-allowed disabled:opacity-50`}
      disabled={disabled}
      onClick={onToggle}
      type="button"
    >
      <PenLine size={13} />
      {included ? (automatic ? "Signature on (automatic)" : "Signature on") : "Add signature"}
    </button>
  );
}
