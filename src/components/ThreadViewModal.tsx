import { useRef } from "react";
import type { FormEvent } from "react";
import { Download, FileText, Mail, Send, X } from "lucide-react";
import type {
  GmailReplyAttachment,
  GmailReplyThread,
  GmailThreadMessage,
  MailTemplate,
} from "../domain/mailer";
import { ComposeToolbar } from "./ComposeToolbar";
import { TemplatesAndNotesSidebar } from "./TemplatesAndNotesSidebar";
import { formatFileSize, formatReceivedAt } from "./replyFormatting";

interface ThreadViewModalProps {
  open: boolean;
  onClose: () => void;
  thread: GmailReplyThread | null;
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
  templatesSidebarOpen: boolean;
  setTemplatesSidebarOpen: (open: boolean) => void;
  onInsertTemplate: (template: MailTemplate) => void;
  onDraftChange: (body: string) => void;
  onSendReply: (thread: GmailReplyThread, body: string) => Promise<boolean>;
  onDownloadAttachment: (
    thread: GmailReplyThread,
    message: GmailThreadMessage,
    attachment: GmailReplyAttachment,
  ) => void;
}

export function ThreadViewModal({
  open,
  onClose,
  thread,
  draft,
  replySending,
  smtpReady,
  smtpFromEmail,
  signature,
  templatesSidebarOpen,
  setTemplatesSidebarOpen,
  onInsertTemplate,
  onDraftChange,
  onSendReply,
  onDownloadAttachment,
}: ThreadViewModalProps) {
  if (!open || !thread) return null;

  const replyRef = useRef<HTMLTextAreaElement>(null);
  const hasReceivedMessage = thread.messages.some((message) => !message.isFromUser);
  const submitReply = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!draft.trim() || replySending) return;
    if (await onSendReply(thread, draft)) onDraftChange("");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Thread view"
      onClick={onClose}
    >
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-sm"
        onClick={(event) => {
          event.stopPropagation();
        }}
      />
      <div
        className="relative w-full max-w-3xl max-h-[90vh] flex flex-col border border-slate-200 bg-white shadow-2xl rounded-xl"
        role="dialog"
        aria-modal="true"
        aria-label="Thread view"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-100 px-5 py-4 bg-white">
          <div className="flex items-center gap-2">
            <Mail className="text-slate-500" size={16} />
            <h3 className="text-sm font-semibold text-slate-900">
              {thread.subject || "(no subject)"}
            </h3>
          </div>
          <button
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
            onClick={(event) => {
              event.stopPropagation();
              onClose();
            }}
            type="button"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {thread.messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-center">
              <Mail className="text-slate-300" size={24} />
              <p className="mt-3 text-sm text-slate-500">No messages in this thread.</p>
            </div>
          ) : (
            thread.messages.map((message: GmailThreadMessage) => (
              <article
                key={message.id}
                className={`rounded-2xl p-4 shadow-sm ${
                  message.isFromUser
                    ? "ml-auto max-w-[80%] border border-violet-200 bg-violet-100/80"
                    : "max-w-[90%] border border-slate-200 bg-white"
                }`}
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
                    {message.attachments.map((attachment: GmailReplyAttachment) => (
                      <li key={attachment.id}>
                        <button
                          className="inline-flex max-w-full items-center gap-2 rounded-lg bg-slate-50 px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-100"
                          onClick={(event) => {
                            event.stopPropagation();
                            onDownloadAttachment(thread, message, attachment);
                          }}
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
            ))
          )}
        </div>

        {hasReceivedMessage && (
          <form
            className="shrink-0 border-t border-slate-100 p-5 bg-white"
            onSubmit={(event) => void submitReply(event)}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <label className="text-xs font-semibold text-slate-700" htmlFor="modal-thread-reply">
                Reply to {thread.replyToName || thread.replyToEmail}
              </label>
              <div className="flex flex-col items-center gap-2">
                <button
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-sm font-medium text-slate-700 outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200 disabled:opacity-50 disabled:cursor-not-allowed"
                  disabled={replySending}
                  onClick={(event) => {
                    event.stopPropagation();
                    setTemplatesSidebarOpen(true);
                  }}
                  type="button"
                >
                  <FileText size={14} className="text-slate-400" />
                  Templates & notes
                </button>
              </div>
            </div>
            <ComposeToolbar
              textareaRef={replyRef}
              value={draft}
              onChange={onDraftChange}
              disabled={replySending}
              signature={signature}
            />
            <textarea
              className="min-h-28 w-full resize-y rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-sm leading-6 text-slate-700 outline-none focus:border-violet-400 focus:ring-4 focus:ring-violet-100"
              disabled={replySending}
              id="modal-thread-reply"
              ref={replyRef}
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
        <TemplatesAndNotesSidebar
          open={templatesSidebarOpen}
          onClose={() => setTemplatesSidebarOpen(false)}
          onInsertTemplate={onInsertTemplate}
        />
      </div>
    </div>
  );
}
