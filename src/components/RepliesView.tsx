import { Delete, ExternalLink, Mail, MessageSquareReply, RefreshCw } from "lucide-react";
import type {
  GmailReplyAttachment,
  GmailReplyFollowUpStatus,
  GmailReplyThread,
  GmailThreadMessage,
  MailTemplate,
} from "../domain/mailer";
import type {
  GmailFollowUpCategory,
  GmailFollowUpBatch,
  GmailFollowUpGroups,
} from "../domain/gmailFollowUp";
import { GmailReplyThreadPanel } from "./GmailReplyThreadPanel";
import { ThreadViewModal } from "./ThreadViewModal";
import { formatReceivedAt } from "./replyFormatting";

function latestIncomingMessage(thread: GmailReplyThread) {
  return [...thread.messages].reverse().find((message) => !message.isFromUser);
}

export function RepliesView({
  threads,
  batches,
  categories,
  category,
  selectedThreadStatus,
  selectedThread,
  loading,
  error,
  connected,
  draft,
  replySending,
  smtpReady,
  smtpFromEmail,
  signature,
  templatesSidebarOpen,
  setTemplatesSidebarOpen,
  onInsertTemplate,
  onCategoryChange,
  onRefresh,
  refreshing,
  onUpdateFollowUpStatus,
  onConnect,
  onReconnect,
  onSelectThread,
  onDraftChange,
  onSendReply,
  onDownloadAttachment,
  threadViewModalOpen,
  setThreadViewModalOpen,
  expandedThread,
  setExpandedThread,
  deleteThread,
}: {
  threads: GmailReplyThread[];
  batches: GmailFollowUpBatch[];
  categories: GmailFollowUpGroups;
  category: GmailFollowUpCategory;
  selectedThreadStatus?: GmailReplyFollowUpStatus;
  selectedThread: GmailReplyThread | null;
  loading: boolean;
  error: string | null;
  connected: boolean;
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
  onCategoryChange: (category: GmailFollowUpCategory) => void;
  onUpdateFollowUpStatus: (
    threadId: string,
    status: GmailReplyFollowUpStatus | null,
  ) => void;
  onConnect: () => void;
  onReconnect: () => void;
  onSelectThread: (threadId: string) => void;
  onDraftChange: (body: string) => void;
  onSendReply: (thread: GmailReplyThread, body: string) => Promise<boolean>;
  onDownloadAttachment: (
    thread: GmailReplyThread,
    message: GmailThreadMessage,
    attachment: GmailReplyAttachment,
  ) => void;
  threadViewModalOpen: boolean;
  setThreadViewModalOpen: (open: boolean) => void;
  expandedThread: GmailReplyThread | null;
  setExpandedThread: (thread: GmailReplyThread | null) => void;
  deleteThread: (threadId: string) => Promise<void>;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {error && (
        <div className="border-b border-rose-100 bg-rose-50 px-5 py-3">
          <p className="text-xs text-rose-700">{error}</p>
          {error.includes("Reconnect Gmail") && (
            <button
              className="mt-2 text-xs font-semibold text-slate-700 underline"
              onClick={onReconnect}
              type="button"
            >
              Reconnect Gmail
            </button>
          )}
        </div>
      )}
      {!connected ? (
        <div className="flex flex-col items-center px-6 py-14 text-center">
          <Mail className="text-slate-400" size={22} />
          <p className="mt-3 text-sm font-semibold text-slate-800">Connect Gmail to view replies</p>
          <button
            className="mt-4 rounded-lg bg-black px-4 py-2 text-xs font-semibold text-white hover:bg-gray-900"
            onClick={onConnect}
            type="button"
          >
            Connect Gmail
          </button>
        </div>
      ) : loading && !threads.length ? (
        <div className="px-5 py-14 text-center text-sm text-slate-500">Checking Gmail for replies…</div>
      ) : (
        <>
          <nav aria-label="Follow up categories" className="flex flex-wrap gap-2 border-b border-slate-100 px-5 py-3">
            {([
              ["new", "New"],
              ["pending", "Pending"],
              ["ignored", "Ignored"],
              ["all", "All"],
            ] as const).map(([id, label]) => (
              <button
                aria-pressed={category === id}
                className={`rounded-lg px-3 py-2 text-xs font-semibold ${
                  category === id
                    ? "bg-violet-100 text-violet-800"
                    : "text-slate-500 hover:bg-slate-100"
                }`}
                key={id}
                onClick={() => onCategoryChange(id)}
                type="button"
              >
                {label} <span className="ml-1 opacity-70">{categories[id].length}</span>
              </button>
            ))}
            <p className="ml-auto self-center flex items-center gap-2 text-[11px] text-slate-400">
              Conversations are saved encrypted on this device.
              <button
                aria-label="Refresh Gmail replies"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={refreshing}
                onClick={onRefresh}
                type="button"
              >
                <RefreshCw className={refreshing ? "animate-spin" : ""} size={13} />
              </button>
            </p>
          </nav>
          {threads.length ? (
            <div className="grid min-h-[560px] md:h-[min(72vh,900px)] md:grid-cols-[minmax(230px,0.75fr)_minmax(0,1.5fr)]">
              <nav
                aria-label={`${category} follow-ups`}
                className="min-h-0 overflow-y-auto border-b border-slate-100 md:border-b-0 md:border-r"
              >
                {batches.map((batch) => (
                  <section key={batch.id}>
                    <h3 className="sticky top-0 z-10 flex justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      <span className="min-w-0">
                        {batch.batchId ? "Send batch" : "Individual send"} · {formatReceivedAt(batch.sentAt)}
                      </span>
                      <span className="shrink-0 normal-case tracking-normal">
                        {batch.threads.length} conversation{batch.threads.length === 1 ? "" : "s"}
                      </span>
                    </h3>
                    {batch.threads.map((thread) => {
                      const latestReply = latestIncomingMessage(thread);
                      const selected = selectedThread?.id === thread.id;
                      return (
                        <button
                          aria-current={selected ? "true" : undefined}
                          className={`w-full border-b border-slate-100 px-4 py-4 text-left transition hover:bg-slate-50 ${
                            selected ? "bg-violet-50/70" : "bg-white"
                          }`}
                          key={thread.id}
                          onClick={() => onSelectThread(thread.id)}
                          type="button"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="truncate text-xs font-semibold text-slate-800">
                                {latestReply?.fromName || latestReply?.fromEmail || thread.replyToEmail}
                              </p>
                              <time className="shrink-0 text-[10px] text-slate-400">
                                {formatReceivedAt(thread.receivedAt)}
                              </time>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                aria-label={`Expand ${thread.subject}`}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setExpandedThread(thread);
                                  setThreadViewModalOpen(true);
                                }}
                                type="button"
                              >
                                <ExternalLink size={14} />
                              </button>
                              <button
                                aria-label={`Expand and reply to ${thread.subject}`}
                                className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 hover:text-black"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  onDraftChange("");
                                  setExpandedThread(thread);
                                  setThreadViewModalOpen(true);
                                }}
                                type="button"
                              >
                                <MessageSquareReply size={14} />
                              </button>
                              <button
                                aria-label={`Delete ${thread.subject}`}
                                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  deleteThread(thread.id);
                                }}
                                type="button"
                              >
                                <Delete size={14} />
                              </button>
                            </div>
                          </div>
                          <p className="mt-1 truncate text-xs font-medium text-slate-700">
                            {thread.subject || "(no subject)"}
                          </p>
                          <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-slate-500">
                            {latestReply?.body || "No readable text in this reply."}
                          </p>
                        </button>
                      );
                    })}
                  </section>
                ))}
              </nav>
              {selectedThread ? (
                <GmailReplyThreadPanel
                  draft={draft}
                  onDraftChange={onDraftChange}
                  onDownloadAttachment={onDownloadAttachment}
                  onSendReply={onSendReply}
                  onUpdateFollowUpStatus={onUpdateFollowUpStatus}
                  replySending={replySending}
                  signature={signature}
                  smtpFromEmail={smtpFromEmail}
                  smtpReady={smtpReady}
                  status={selectedThreadStatus}
                  thread={selectedThread}
                  templatesSidebarOpen={templatesSidebarOpen}
                  setTemplatesSidebarOpen={setTemplatesSidebarOpen}
                  onInsertTemplate={onInsertTemplate}
                />
              ) : (
                <div className="flex items-center justify-center p-8 text-center text-sm text-slate-500">
                  <MessageSquareReply className="mr-2 text-slate-300" size={18} />
                  Select a conversation to open its thread.
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center px-6 py-14 text-center">
              <MessageSquareReply className="text-slate-300" size={22} />
              <p className="mt-3 text-sm font-semibold text-slate-800">
                {category === "new"
                  ? "No new follow-ups"
                  : category === "pending"
                    ? "No pending follow-ups"
                    : category === "ignored"
                      ? "No ignored conversations"
                      : "No conversations"}
              </p>
              <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">
                {category === "new"
                  ? "New replies across your Gmail history will appear here until you reply, defer, or ignore them."
                  : category === "pending"
                    ? "Move a new conversation here when you want to follow up later."
                    : category === "ignored"
                      ? "Ignored conversations stay here until you restore them."
                      : "Matching conversations from your Gmail history will appear here."}
              </p>
              {category === "new" && categories.all.length > 0 && (
                <button
                  className="mt-4 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  onClick={() => onCategoryChange("all")}
                  type="button"
                >
                  Show all conversations
                </button>
              )}
            </div>
          )}
        </>
      )}
      <ThreadViewModal
        open={threadViewModalOpen}
        onClose={() => {
          setThreadViewModalOpen(false);
          setExpandedThread(null);
        }}
        thread={expandedThread}
        draft={draft}
        replySending={replySending}
        smtpReady={smtpReady}
        smtpFromEmail={smtpFromEmail}
        signature={signature}
        templatesSidebarOpen={templatesSidebarOpen}
        setTemplatesSidebarOpen={setTemplatesSidebarOpen}
        onInsertTemplate={onInsertTemplate}
        onDraftChange={onDraftChange}
        onSendReply={onSendReply}
        onDownloadAttachment={onDownloadAttachment}
      />
    </section>
  );
}
