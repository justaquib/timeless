import { FileText } from "lucide-react";
import { EmailSignatureToggle } from "./EmailSignatureToggle";
import { RichTextToolbar } from "./RichTextToolbar";

interface ComposeToolbarProps {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  signature: {
    text: string;
    included: boolean;
    automatic: boolean;
    disabled?: boolean;
    onToggle: () => void;
  };
  onOpenTemplates?: () => void;
}

export function ComposeToolbar({
  textareaRef,
  value,
  onChange,
  disabled = false,
  signature,
  onOpenTemplates,
}: ComposeToolbarProps) {
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1.5">
      <RichTextToolbar
        textareaRef={textareaRef}
        value={value}
        onChange={onChange}
        disabled={disabled}
        className="contents"
      />
      <EmailSignatureToggle
        automatic={signature.automatic}
        disabled={signature.disabled ?? false}
        included={signature.included}
        onToggle={signature.onToggle}
        text={signature.text}
      />
      {onOpenTemplates && (
        <button
          aria-label="Templates & notes"
          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-sm font-medium text-slate-700 outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
          onClick={onOpenTemplates}
          type="button"
        >
          <FileText size={14} className="text-slate-400" />
          Templates & notes
        </button>
      )}
    </div>
  );
}