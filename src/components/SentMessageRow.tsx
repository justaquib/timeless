import { MailCheck } from "lucide-react";
import type { SentMailRecord } from "../domain/mailer";
import { formatReceivedAt } from "./replyFormatting";

export function SentMessageRow({
  message,
  onSelect,
}: {
  message: SentMailRecord;
  onSelect: (message: SentMailRecord) => void;
}) {
  return (
    <article
      className="flex w-full cursor-pointer items-center gap-3 px-5 py-4 text-left transition hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none"
      onClick={() => onSelect(message)}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(message);
        }
      }}
    >
      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
        <MailCheck size={17} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-xs font-semibold text-slate-800">
          {message.recipientName || message.recipientEmail}
        </p>
        <p className="truncate text-xs text-slate-500">
          {message.recipientEmail} · {message.subject}
        </p>
        <p className="mt-1 truncate text-[10px] text-slate-400">From {message.fromEmail}</p>
      </div>
      <time
        className="shrink-0 text-[11px] text-slate-400"
        dateTime={new Date(message.sentAt).toISOString()}
      >
        {formatReceivedAt(message.sentAt)}
      </time>
    </article>
  );
}
