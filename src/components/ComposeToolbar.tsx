import { useCallback } from "react";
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
import { EmailSignatureToggle } from "./EmailSignatureToggle";

type FormatAction =
  | "bold"
  | "italic"
  | "underline"
  | "link"
  | "insertImage"
  | "bulletList"
  | "orderedList"
  | "quote"
  | "removeFormat";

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
}

function replaceRange(value: string, start: number, end: number, replacement: string) {
  return value.slice(0, start) + replacement + value.slice(end);
}

function stripMarkup(text: string) {
  return text
    .replace(/\*\*/g, "")
    .replace(/^(\s*[*_])\s*/gm, "")
    .replace(/\s*([*_])\s*$/gm, "")
    .replace(/^(\s*)>\s*/gm, "$1")
    .replace(/^(\s*)[•\-]\s*/gm, "$1")
    .replace(/^(\s*)\d+\.\s*/gm, "$1")
    .replace(/<\/?u>/g, "");
}

export function ComposeToolbar({
  textareaRef,
  value,
  onChange,
  disabled = false,
  signature,
}: ComposeToolbarProps) {
  const applyFormat = useCallback(
    (action: FormatAction) => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      const start = textarea.selectionStart ?? 0;
      const end = textarea.selectionEnd ?? 0;
      const selected = value.slice(start, end);

      let next = value;
      let nextStart = start;
      let nextEnd = end;

      switch (action) {
        case "bold":
          next = replaceRange(value, start, end, `**${selected}**`);
          nextStart = start + 2;
          nextEnd = end + 2;
          break;
        case "italic":
          next = replaceRange(value, start, end, `*${selected}*`);
          nextStart = start + 1;
          nextEnd = end + 1;
          break;
        case "underline":
          next = replaceRange(value, start, end, `<u>${selected}</u>`);
          nextStart = start + 3;
          nextEnd = end + 3;
          break;
        case "link": {
          const url = window.prompt("Link URL", "https://");
          if (url === null) return;
          const text = selected || "Link text";
          next = replaceRange(value, start, end, `[${text}](${url})`);
          nextStart = start;
          nextEnd = start + `[${text}](${url})`.length;
          break;
        }
        case "insertImage": {
          const url = window.prompt("Image URL", "https://");
          if (url === null) return;
          next = replaceRange(value, start, end, `![Image](${url})`);
          nextStart = start;
          nextEnd = start + `![Image](${url})`.length;
          break;
        }
        case "bulletList": {
          const lines = selected.split("\n");
          const replacement = lines.map((line) => (line.trim() ? `• ${line}` : line)).join("\n");
          next = replaceRange(value, start, end, replacement);
          nextEnd = start + replacement.length;
          break;
        }
        case "orderedList": {
          let index = 1;
          const lines = selected.split("\n");
          const replacement = lines
            .map((line) => (line.trim() ? `${index++}. ${line}` : line))
            .join("\n");
          next = replaceRange(value, start, end, replacement);
          nextEnd = start + replacement.length;
          break;
        }
        case "quote": {
          const lines = selected.split("\n");
          const replacement = lines.map((line) => `> ${line}`).join("\n");
          next = replaceRange(value, start, end, replacement);
          nextEnd = start + replacement.length;
          break;
        }
        case "removeFormat": {
          next = replaceRange(value, start, end, stripMarkup(selected));
          nextEnd = start + stripMarkup(selected).length;
          break;
        }
      }

      textarea.value = next;
      textarea.setSelectionRange(nextStart, nextEnd);
      onChange(next);
      textarea.focus();
    },
    [textareaRef, value, onChange],
  );

  return (
    <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white px-2 py-1.5">
      {TOOLBAR_ITEMS.map((item) => {
        if (item.type === "separator") {
          return (
            <span
              key="sep"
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
      <EmailSignatureToggle
        automatic={signature.automatic}
        disabled={signature.disabled ?? false}
        included={signature.included}
        onToggle={signature.onToggle}
        text={signature.text}
      />
    </div>
  );
}
