import { useRef } from "react";
import { useRichTextPaste } from "../hooks/useRichTextPaste";
import { RichTextToolbar } from "./RichTextToolbar";

interface RichTextEditorProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  textareaClassName: string;
  containerClassName?: string;
  toolbarClassName?: string;
}

export function RichTextEditor({
  id,
  label,
  value,
  onChange,
  placeholder,
  disabled = false,
  textareaClassName,
  containerClassName = "",
  toolbarClassName,
}: RichTextEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const handlePaste = useRichTextPaste(value, onChange);

  return (
    <div className={containerClassName}>
      <RichTextToolbar
        textareaRef={textareaRef}
        value={value}
        onChange={onChange}
        disabled={disabled}
        className={toolbarClassName}
      />
      <label className="sr-only" htmlFor={id}>
        {label}
      </label>
      <textarea
        id={id}
        ref={textareaRef}
        className={`mt-1.5 ${textareaClassName}`}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.value)}
        onPaste={handlePaste}
        placeholder={placeholder}
        value={value}
      />
    </div>
  );
}