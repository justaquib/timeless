import { useCallback, type RefObject } from "react";

export type FormatAction =
  | "bold"
  | "italic"
  | "underline"
  | "link"
  | "insertImage"
  | "bulletList"
  | "orderedList"
  | "quote"
  | "removeFormat";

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

export function useRichTextFormatting({
  textareaRef,
  value,
  onChange,
  disabled = false,
}: {
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  return useCallback(
    (action: FormatAction) => {
      if (disabled) return;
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
    [textareaRef, value, onChange, disabled],
  );
}