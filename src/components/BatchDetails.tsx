import { MailCheck } from "lucide-react";
import type { SentBatch } from "../domain/sentBatches";
import { formatReceivedAt } from "./replyFormatting";

export function BatchDetails({ batch }: { batch: SentBatch }) {
  const primaryMessage = batch.messages[0];
  const subject = primaryMessage?.subject ?? "(no subject)";
  const fromEmail = primaryMessage?.fromEmail ?? "";
  const batchRecipients = batch.messages
    .map((message) => `${message.recipientName || message.recipientEmail} <${message.recipientEmail}>`)
    .join(", ");
  const sortedMessages = [...batch.messages].sort((first, second) => first.sentAt - second.sentAt);

  return (
    <div className="space-y-6">
      <dl className="grid gap-4 sm:grid-cols-[140px_minmax(0,1fr)]">
        <dt className="text-xs font-semibold text-slate-500">Batch</dt>
        <dd className="min-w-0 break-all text-xs text-slate-500">
          {batch.batchId ?? "Individual send"}
        </dd>
        <dt className="text-xs font-semibold text-slate-500">Subject</dt>
        <dd className="min-w-0 break-words text-sm font-semibold text-slate-800">{subject}</dd>
        <dt className="text-xs font-semibold text-slate-500">From</dt>
        <dd className="min-w-0 break-words text-sm text-slate-800">{fromEmail}</dd>
        <dt className="text-xs font-semibold text-slate-500">Sent at</dt>
        <dd className="min-w-0 text-sm text-slate-800">{formatReceivedAt(batch.sentAt)}</dd>
        <dt className="text-xs font-semibold text-slate-500">Recipients</dt>
        <dd className="min-w-0 break-words text-sm text-slate-800">{batchRecipients}</dd>
      </dl>

      {primaryMessage?.body && (
        <div className="border-t border-slate-100 pt-4">
          <p className="text-xs font-semibold text-slate-500">Original email body</p>
          <p className="mt-2 min-h-16 w-full whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">
            {primaryMessage.body}
          </p>
        </div>
      )}

      {sortedMessages.length > 1 && (
        <div className="border-t border-slate-100 pt-4">
          <p className="text-xs font-semibold text-slate-500">
            Message history ({sortedMessages.length} messages in chronological order)
          </p>
          <div className="mt-2 space-y-2">
            {sortedMessages.map((message) => (
              <div
                className="flex items-start gap-2 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2"
                key={message.messageId}
              >
                <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                  <MailCheck size={13} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-800">
                    {message.recipientName || message.recipientEmail}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">{message.subject}</p>
                </div>
                <time className="shrink-0 text-[10px] text-slate-400">
                  {formatReceivedAt(message.sentAt)}
                </time>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
