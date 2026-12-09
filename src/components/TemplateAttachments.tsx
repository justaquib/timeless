import { useRef, useState } from "react";
import { Paperclip, Plus, UploadCloud, X } from "lucide-react";
import type { MailAttachment } from "../domain/mailer";

function formatSize(bytes: number) {
  if (bytes === 0) return "0 KB";
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function TemplateAttachments({
  attachments,
  pendingFiles,
  onSelectFiles,
  onRemoveAttachment,
  onRemovePending,
}: {
  attachments: MailAttachment[];
  pendingFiles: File[];
  onSelectFiles: (files: File[]) => void;
  onRemoveAttachment: (id: string) => void;
  onRemovePending: (index: number) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const totalBytes =
    attachments.reduce((total, attachment) => total + attachment.size, 0) +
    pendingFiles.reduce((total, file) => total + file.size, 0);
  const fileCount = attachments.length + pendingFiles.length;
  const usagePercent = Math.min(100, (totalBytes / (10 * 1024 * 1024)) * 100);

  return (
    <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/40">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Template attachments</p>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {fileCount} of 10 files · {formatSize(totalBytes)} of 10 MB
          </p>
        </div>
        <input
          accept="*/*"
          className="hidden"
          multiple
          onChange={(event) => {
            onSelectFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
          ref={fileInput}
          type="file"
        />
        <button
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 hover:border-gray-300 hover:text-gray-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white"
          onClick={() => fileInput.current?.click()}
          type="button"
        >
          <Plus size={14} /> Add files
        </button>
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className="h-full rounded-full bg-slate-700 transition-[width] dark:bg-slate-300"
          style={{ width: `${usagePercent}%` }}
        />
      </div>

      {attachments.length + pendingFiles.length > 0 ? (
        <ul className="mt-3 space-y-2">
          {attachments.map((attachment) => (
            <li
              className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-800"
              key={attachment.id}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                <Paperclip size={13} />
              </span>
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                {attachment.name}
              </span>
              <span className="text-[10px] text-slate-400">{formatSize(attachment.size)}</span>
              <button
                aria-label={`Remove ${attachment.name}`}
                className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                onClick={() => onRemoveAttachment(attachment.id)}
                type="button"
              >
                <X size={14} />
              </button>
            </li>
          ))}
          {pendingFiles.map((file, index) => (
            <li
              className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 dark:border-amber-900/70 dark:bg-amber-950/20"
              key={`${file.name}-${file.lastModified}-${index}`}
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-600 dark:bg-amber-900/40 dark:text-amber-300">
                <Paperclip size={13} />
              </span>
              <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-700 dark:text-slate-200">
                {file.name}
              </span>
              <span className="text-[10px] text-amber-600">Pending · {formatSize(file.size)}</span>
              <button
                aria-label={`Remove ${file.name}`}
                className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
                onClick={() => onRemovePending(index)}
                type="button"
              >
                <X size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <button
          className={`mt-3 flex w-full items-center justify-center gap-2.5 rounded-xl border border-dashed px-3 py-4 text-xs transition ${
            dragging
              ? "border-slate-500 bg-slate-100 text-slate-700 dark:border-slate-400 dark:bg-slate-800 dark:text-slate-200"
              : "border-slate-300 bg-white text-slate-500 hover:border-slate-400 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400 dark:hover:border-slate-600 dark:hover:text-slate-200"
          }`}
          onClick={() => fileInput.current?.click()}
          onDragEnter={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            setDragging(false);
          }}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            onSelectFiles(Array.from(event.dataTransfer.files));
          }}
          type="button"
        >
          <UploadCloud size={16} />
          Drop files here or choose files
        </button>
      )}
    </section>
  );
}
