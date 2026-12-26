import {
  Bold,
  Eraser,
  Image,
  Italic,
  Link,
  List,
  ListOrdered,
  Quote,
  Underline,
} from "lucide-react";
import type { SVGProps } from "react";
import { useRichTextFormatting, type FormatAction } from "../hooks/useRichTextFormatting";

interface ToolbarButton {
  type: "button";
  action: FormatAction;
  label: string;
  icon: React.ComponentType<{ size?: number } & SVGProps<SVGSVGElement>>;
}

interface Separator {
  type: "separator";
}

type ToolbarItem = ToolbarButton | Separator;

const TOOLBAR_ITEMS: ToolbarItem[] = [
  { type: "button", action: "bold", label: "Bold", icon: Bold },
  { type: "button", action: "italic", label: "Italic", icon: Italic },
  { type: "button", action: "underline", label: "Underline", icon: Underline },
  { type: "separator" },
  { type: "button", action: "link", label: "Link", icon: Link },
  { type: "button", action: "insertImage", label: "Insert image", icon: Image },
  { type: "separator" },
  { type: "button", action: "bulletList", label: "Bulleted list", icon: List },
  { type: "button", action: "orderedList", label: "Numbered list", icon: ListOrdered },
  { type: "button", action: "quote", label: "Quote", icon: Quote },
  { type: "separator" },
  { type: "button", action: "removeFormat", label: "Remove formatting", icon: Eraser },
];

interface RichTextToolbarProps {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  className?: string;
}

export function RichTextToolbar({
  textareaRef,
  value,
  onChange,
  disabled = false,
  className = "flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1.5",
}: RichTextToolbarProps) {
  const applyFormat = useRichTextFormatting({ textareaRef, value, onChange, disabled });

  return (
    <div className={className}>
      {TOOLBAR_ITEMS.map((item, index) => {
        if (item.type === "separator") {
          return (
            <span
              key={`separator-${index}`}
              className="shrink-0 w-[1px] h-4 bg-slate-200 mx-0.5"
              aria-hidden="true"
            />
          );
        }
        const Icon = item.icon;
        return (
          <button
            key={item.action}
            aria-label={item.label}
            title={item.label}
            className="shrink-0 size-8 rounded-lg p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-500 disabled:opacity-50 disabled:cursor-not-allowed"
            disabled={disabled}
            onClick={() => applyFormat(item.action)}
            type="button"
          >
            <Icon size={13} />
          </button>
        );
      })}
    </div>
  );
}