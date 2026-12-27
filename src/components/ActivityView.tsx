import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Layers, MailCheck, Pencil, RefreshCw, Search } from "lucide-react";
import type { QueueItem, SentMailRecord } from "../domain/mailer";
import { groupSentMailByBatch } from "../domain/sentBatches";
import type { SentBatch } from "../domain/sentBatches";
import { DeliveryIcon } from "./DeliveryIcon";
import { Modal } from "./Modal";
import { SentMessageRow } from "./SentMessageRow";
import { formatReceivedAt } from "./replyFormatting";

const PAGE_SIZE = 50;

function sentMailMatches(message: SentMailRecord, query: string) {
  const haystack = `${message.recipientName ?? ""} ${message.recipientEmail ?? ""} ${message.subject ?? ""} ${message.fromEmail ?? ""}`.toLowerCase();
  return haystack.includes(query);
}

function pageNumbers(current: number, total: number): (number | "ellipsis")[] {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const pages: (number | "ellipsis")[] = [1];
  if (current > 3) pages.push("ellipsis");
  for (let page = Math.max(2, current - 1); page <= Math.min(total - 1, current + 1); page += 1) {
    pages.push(page);
  }
  if (current < total - 2) pages.push("ellipsis");
  pages.push(total);
  return pages;
}

export function ActivityView({
  sentMail,
  failedQueue,
  canRecoverGmailSent,
  onRecoverGmailSent,
  recoveringGmailSent,
  onManageBatch,
}: {
  sentMail: SentMailRecord[];
  failedQueue: QueueItem[];
  canRecoverGmailSent: boolean;
  onRecoverGmailSent: () => void;
  recoveringGmailSent: boolean;
  onManageBatch: (batch: SentBatch) => void;
}) {
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState("");
  const [selectedMessage, setSelectedMessage] = useState<SentMailRecord | null>(null);

  const filteredMail = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) return sentMail;
    return sentMail.filter((message) => sentMailMatches(message, normalizedQuery));
  }, [sentMail, query]);

  const filteredBatches = useMemo(() => groupSentMailByBatch(filteredMail), [filteredMail]);

  const totalPages = Math.max(1, Math.ceil(filteredBatches.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * PAGE_SIZE;
  const pageBatches = filteredBatches.slice(startIndex, startIndex + PAGE_SIZE);

  const goToPage = (nextPage: number) => {
    setPage(Math.min(Math.max(1, nextPage), totalPages));
  };

  return (
    <div className="space-y-5">
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Sent mail</h2>
            <p className="mt-1 text-xs text-slate-500">
              {sentMail.length} successful message{sentMail.length === 1 ? "" : "s"} saved on this device.
              Messages sent together are grouped as one batch.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-44 flex-1 sm:flex-none">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={14} />
              <input
                aria-label="Search sent mail"
                className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                placeholder="Search recipient or subject"
                type="search"
                value={query}
              />
            </label>
            {canRecoverGmailSent && (
              <button
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                disabled={recoveringGmailSent}
                onClick={onRecoverGmailSent}
                type="button"
              >
                <RefreshCw className={recoveringGmailSent ? "animate-spin" : ""} size={14} />
                {recoveringGmailSent ? "Recovering…" : "Recover recent Gmail sends"}
              </button>
            )}
          </div>
        </div>
        {sentMail.length ? (
          filteredMail.length ? (
            <>
              <div className="divide-y divide-slate-100">
                {pageBatches.map((batch) => (
                  <section key={batch.id}>
                    <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50 px-5 py-2.5">
                        <Layers className="shrink-0 text-slate-400" size={14} />
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                          Send batch
                        </span>
                        <span className="text-xs text-slate-500">
                          {batch.messages.length} message{batch.messages.length === 1 ? "" : "s"}
                        </span>
                        {batch.messages[0]?.subject && (
                          <span className="min-w-0 truncate text-xs text-slate-500">
                            {batch.messages[0].subject}
                          </span>
                        )}
                        <time
                          className="ml-auto shrink-0 text-[11px] text-slate-400"
                          dateTime={new Date(batch.sentAt).toISOString()}
                        >
                          {formatReceivedAt(batch.sentAt)}
                        </time>
                        <button
                          aria-label="Manage batch recipients and send follow-up"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-100"
                          onClick={() => onManageBatch(batch)}
                          type="button"
                        >
                          <Pencil size={13} />
                          Manage batch
                        </button>
                    </div>
                    {batch.messages.map((message) => (
                      <SentMessageRow
                        key={message.messageId}
                        message={message}
                        onSelect={setSelectedMessage}
                      />
                    ))}
                  </section>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-3">
                <p className="text-[11px] text-slate-500">
                  Showing {startIndex + 1}–{Math.min(startIndex + PAGE_SIZE, filteredBatches.length)} of{" "}
                  {filteredBatches.length} batch{filteredBatches.length === 1 ? "" : "es"}
                </p>
                <div className="flex items-center gap-1">
                  <button
                    aria-label="Previous page"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={currentPage <= 1}
                    onClick={() => goToPage(currentPage - 1)}
                    type="button"
                  >
                    <ChevronLeft size={15} />
                  </button>
                  {pageNumbers(currentPage, totalPages).map((item, index) =>
                    item === "ellipsis" ? (
                      <span key={`ellipsis-${index}`} className="px-1 text-xs text-slate-400">
                        …
                      </span>
                    ) : (
                      <button
                        key={item}
                        aria-current={item === currentPage ? "page" : undefined}
                        className={`min-w-8 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                          item === currentPage
                            ? "bg-black text-white"
                            : "text-slate-600 hover:bg-slate-100"
                        }`}
                        onClick={() => goToPage(item)}
                        type="button"
                      >
                        {item}
                      </button>
                    ),
                  )}
                  <button
                    aria-label="Next page"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={currentPage >= totalPages}
                    onClick={() => goToPage(currentPage + 1)}
                    type="button"
                  >
                    <ChevronRight size={15} />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-col items-center px-6 py-16 text-center">
              <div className="flex size-12 items-center justify-center rounded-2xl bg-gray-100 text-black">
                <Search size={21} />
              </div>
              <p className="mt-3 text-sm font-semibold text-slate-800">No matching messages</p>
              <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">
                Try a different recipient, email, or subject.
              </p>
            </div>
          )
        ) : (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-2xl bg-gray-100 text-black">
              <MailCheck size={21} />
            </div>
            <p className="mt-3 text-sm font-semibold text-slate-800">No emails sent yet</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-slate-500">
              Successful messages will stay in this list across app restarts.
            </p>
          </div>
        )}
      </section>

      {failedQueue.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-rose-100 bg-white shadow-sm">
          <div className="border-b border-rose-100 px-5 py-4">
            <h2 className="text-sm font-semibold text-slate-900">Recent delivery issues</h2>
            <p className="mt-1 text-xs text-slate-500">Failed attempts from the current app session.</p>
          </div>
          <div className="divide-y divide-slate-100">
            {failedQueue.map((item, index) => (
              <div className="flex items-center gap-3 px-5 py-3.5" key={`${item.recipient.id}-${index}`}>
                <DeliveryIcon status={item.status} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-slate-800">{item.recipient.email}</p>
                  <p className="truncate text-xs text-rose-600">{item.error}</p>
                </div>
                <span className="text-xs font-medium text-rose-600">Failed</span>
              </div>
            ))}
          </div>
        </section>
      )}

      <Modal
        onClose={() => setSelectedMessage(null)}
        open={selectedMessage !== null}
        title="Sent message"
      >
        {selectedMessage && (
          <>
            <dl className="grid gap-4 sm:grid-cols-[140px_minmax(0,1fr)]">
              <dt className="text-xs font-semibold text-slate-500">Recipient</dt>
              <dd className="min-w-0 break-words text-sm text-slate-800">
                {selectedMessage.recipientName || selectedMessage.recipientEmail}
                {selectedMessage.recipientName && (
                  <span className="block text-xs text-slate-500">{selectedMessage.recipientEmail}</span>
                )}
              </dd>
              <dt className="text-xs font-semibold text-slate-500">From</dt>
              <dd className="min-w-0 break-words text-sm text-slate-800">{selectedMessage.fromEmail}</dd>
              <dt className="text-xs font-semibold text-slate-500">Subject</dt>
              <dd className="min-w-0 break-words text-sm text-slate-800">{selectedMessage.subject}</dd>
              <dt className="text-xs font-semibold text-slate-500">Sent at</dt>
              <dd className="min-w-0 text-sm text-slate-800">{formatReceivedAt(selectedMessage.sentAt)}</dd>
              <dt className="text-xs font-semibold text-slate-500">Message ID</dt>
              <dd className="min-w-0 break-all text-xs text-slate-500">{selectedMessage.messageId}</dd>
              {selectedMessage.batchId && (
                <>
                  <dt className="text-xs font-semibold text-slate-500">Batch ID</dt>
                  <dd className="min-w-0 break-all text-xs text-slate-500">{selectedMessage.batchId}</dd>
                </>
              )}
            </dl>
            {selectedMessage.body && (
              <div className="mt-5 border-t border-slate-100 pt-4">
                <p className="text-xs font-semibold text-slate-500">Body</p>
                <p className="mt-1 min-h-24 w-full whitespace-pre-wrap break-words text-sm leading-6 text-slate-800">
                  {selectedMessage.body}
                </p>
              </div>
            )}
          </>
        )}
      </Modal>
    </div>
  );
}
