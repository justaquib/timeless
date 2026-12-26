import { useCallback, type ClipboardEvent } from "react";
import { htmlToMarkup } from "../domain/htmlToMarkup";

export function useRichTextPaste(
  value: string,
  onChange: (value: string) => void,
) {
  return useCallback(
    (event: ClipboardEvent<HTMLTextAreaElement>) => {
      const html = event.clipboardData.getData("text/html");
      if (!html) return;
      const markup = htmlToMarkup(html);
      if (!markup) return;
      event.preventDefault();
      const textarea = event.currentTarget;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const startsOnNewLine = start === 0 || value[start - 1] === "\n";
      const endsOnNewLine = end === value.length || value[end] === "\n";
      const separated = markup.includes("\n");
      const leading = separated && !startsOnNewLine && !markup.startsWith("\n") ? "\n" : "";
      const trailing = separated && !endsOnNewLine && !markup.endsWith("\n") ? "\n" : "";
      const inserted = leading + markup + trailing;
      onChange(value.slice(0, start) + inserted + value.slice(end));
      requestAnimationFrame(() => {
        textarea.selectionStart = textarea.selectionEnd = start + inserted.length;
        textarea.focus();
      });
    },
    [onChange, value],
  );
}