import type { FormEvent } from "react";
import {
  ArchiveRestore,
  Clock3,
  Download,
  Send,
} from "lucide-react";
import type {
  GmailReplyAttachment,
  GmailReplyFollowUpStatus,
  GmailReplyThread,
  GmailThreadMessage,
} from "../domain/mailer";
import { EmailSignatureToggle } from "./EmailSignatureToggle";
import { formatFileSize, formatReceivedAt } from "./replyFormatting";

export function GmailReplyThreadPanel({
  thread,
  status,
  draft,
  replySending,
  smtpReady,
  smtpFromEmail,
  signature,
  onDraftChange,
  onSendReply,
  onUpdateFollowUpStatus,
  onDownloadAttachment,
}: {
  thread: GmailReplyThread;
  status?: GmailReplyFollowUpStatus;
  draft: string;
  replySending: boolean;
  smtpReady: boolean;
  smtpFromEmail?: string;
  signature: {
    text: string;
    included: boolean;
    automatic: boolean;
    onToggle: () => void;
  };
  onDraftChange: (body: string) => void;
  onSendReply: (thread: GmailReplyThread, body: string) => Promise<boolean>;
  onUpdateFollowUpStatus: (
    threadId: string,
    status: GmailReplyFollowUpStatus | null,
  ) => void;
  onDownloadAttachment: (
    thread: GmailReplyThread,
    message: GmailThreadMessage,
    attachment: GmailReplyAttachment,
  ) => void;
}) {
  const latestMessage = thread.messages[thread.messages.length - 1];
  const needsReply = Boolean(latestMessage && !latestMessage.isFromUser);
  const submitReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.trim() || replySending) return;
    if (await onSendReply(thread, draft)) onDraftChange("");
  };

  return (
    <div className="flex min-h-[560px] min-w-0 flex-col">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-semibold text-slate-900">
            {thread.subject || "(no subject)"}
          </h3>
          <p className="mt-1 truncate text-xs text-slate-500">
            Replying to {thread.replyToName || thread.replyToEmail}
            {thread.replyToName && ` · ${thread.replyToEmail}`}
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {status === "pending" ? (
            <button
              className="rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
              onClick={() => onUpdateFollowUpStatus(thread.id, null)}
              type="button"
            >
              Return to New
            </button>
          ) : status === "ignored" ? (
            <button
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
              onClick={() => onUpdateFollowUpStatus(thread.id, null)}
              type="button"
            >
              <ArchiveRestore size={13} /> Restore
            </button>
          ) : needsReply ? (
            <>
              <button
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-600 hover:bg-slate-50"
                onClick={() => onUpdateFollowUpStatus(thread.id, "pending")}
                type="button"
              >
                <Clock3 size={13} /> Move to Pending
              </button>
              <button
                className="rounded-lg border border-slate-200 px-2.5 py-2 text-[11px] font-semibold text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                onClick={() => onUpdateFollowUpStatus(thread.id, "ignored")}
                type="button"
              >
                Ignore
              </button>
            </>
          ) : null}
        </div>
      </header>
      <div
        aria-live="polite"
        className="flex-1 space-y-4 overflow-y-auto bg-slate-50/60 p-4 sm:p-5"
      >
        {thread.messages.map((message) => (
          <article
            className={`max-w-[92%] rounded-2xl p-4 shadow-sm ${
              message.isFromUser
                ? "ml-auto bg-violet-100/80"
                : "border border-slate-200 bg-white"
            }`}
            key={message.id}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-xs font-semibold text-slate-800">
                {message.isFromUser ? "You" : message.fromName || message.fromEmail}
              </p>
              <time className="text-[10px] text-slate-400">
                {formatReceivedAt(message.sentAt)}
              </time>
            </div>
            {!message.isFromUser && message.fromName && (
              <p className="mt-0.5 text-[10px] text-slate-400">{message.fromEmail}</p>
            )}
            <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-700">
              {message.body || "No readable text in this message."}
            </p>
            {message.attachments.length > 0 && (
              <ul className="mt-3 space-y-1.5 border-t border-slate-100 pt-3">
                {message.attachments.map((attachment) => (
                  <li key={attachment.id}>
                    <button
                      className="inline-flex max-w-full items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-100"
                      onClick={() => onDownloadAttachment(thread, message, attachment)}
                      type="button"
                    >
                      <Download className="shrink-0 text-slate-400" size={13} />
                      <span className="truncate">{attachment.name}</span>
                      <span className="shrink-0 text-[10px] text-slate-400">
                        {formatFileSize(attachment.size)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ))}
      </div>
      {needsReply && (
        <form
          className="border-t border-slate-100 p-4 sm:p-5"
          onSubmit={(event) => void submitReply(event)}
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-slate-700" htmlFor="thread-reply">
              Reply to {thread.replyToName || thread.replyToEmail}
            </label>
            <EmailSignatureToggle
              automatic={signature.automatic}
              disabled={replySending}
              included={signature.included}
              onToggle={signature.onToggle}
              text={signature.text}
            />
          </div>
          <textarea
            className="min-h-28 w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm leading-6 text-slate-700 outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100"
            disabled={replySending}
            id="thread-reply"
            onChange={(event) => onDraftChange(event.target.value)}
            placeholder="Write your reply…"
            value={draft}
          />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-400">
              {smtpReady
                ? `Sending from ${smtpFromEmail ?? "your configured mail account"}`
                : "Connect an SMTP account in Mail settings to send replies."}
            </p>
            <button
              className="inline-flex items-center gap-2 rounded-lg bg-black px-4 py-2.5 text-xs font-semibold text-white hover:bg-gray-900 disabled:cursor-not-allowed disabled:bg-slate-300"
              disabled={!smtpReady || replySending || !draft.trim() || !thread.replyToMessageId}
              type="submit"
            >
              <Send size={13} />
              {replySending ? "Sending…" : "Send reply"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
