import { Mail, MessageSquareReply, RefreshCw, Send } from "lucide-react";
import type { GmailReply } from "../domain/mailer";

function formatReceivedAt(timestamp: number) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(timestamp);
}

export function RepliesView({
  replies,
  loading,
  error,
  connected,
  onRefresh,
  onConnect,
  onReconnect,
  onFollowUp,
}: {
  replies: GmailReply[];
  loading: boolean;
  error: string | null;
  connected: boolean;
  onRefresh: () => void;
  onConnect: () => void;
  onReconnect: () => void;
  onFollowUp: (reply: GmailReply) => void;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Replies received today</h2>
          <p className="mt-1 text-xs text-slate-500">
            Replies to messages sent from your connected Gmail account.
          </p>
        </div>
        {connected && (
          <button
            aria-label="Refresh Gmail replies"
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            disabled={loading}
            onClick={onRefresh}
            type="button"
          >
            <RefreshCw className={loading ? "animate-spin" : ""} size={15} />
          </button>
        )}
      </header>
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
      ) : loading && !replies.length ? (
        <div className="px-5 py-14 text-center text-sm text-slate-500">Checking Gmail for replies…</div>
      ) : replies.length ? (
        <div className="divide-y divide-slate-100">
          {replies.map((reply) => (
            <article className="px-5 py-4" key={reply.id}>
              <div className="flex flex-wrap items-start gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <MessageSquareReply size={17} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-slate-800">
                    {reply.fromName || reply.fromEmail}
                  </p>
                  {reply.fromName && <p className="truncate text-xs text-slate-500">{reply.fromEmail}</p>}
                  <p className="mt-1 truncate text-xs font-medium text-slate-700">{reply.subject || "(no subject)"}</p>
                </div>
                <time className="shrink-0 text-[11px] text-slate-400" dateTime={new Date(reply.receivedAt).toISOString()}>
                  {formatReceivedAt(reply.receivedAt)}
                </time>
                <button
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  onClick={() => onFollowUp(reply)}
                  type="button"
                >
                  <Send size={13} /> Follow up
                </button>
              </div>
              <p className="ml-12 mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-slate-600">
                {reply.body || "No readable text in this reply."}
              </p>
            </article>
          ))}
        </div>
      ) : (
        <div className="flex flex-col items-center px-6 py-14 text-center">
          <MessageSquareReply className="text-slate-300" size={22} />
          <p className="mt-3 text-sm font-semibold text-slate-800">No replies found today</p>
          <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">
            Replies to messages sent from this Gmail account will show up here.
          </p>
        </div>
      )}
    </section>
  );
}
