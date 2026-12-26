import { CalendarClock, Clock3, LoaderCircle, Send, X } from "lucide-react";
import { renderTokens } from "../domain/mailer";
import type { PublicSmtpSettings, QueueItem, Recipient } from "../domain/mailer";
import type { ScheduledJob } from "../domain/scheduler";

const SCHEDULED_STATUS_LABELS: Record<ScheduledJob["status"], string> = {
  scheduled: "Scheduled",
  sending: "Sending",
  sent: "Sent",
  partial: "Partially sent",
  failed: "Failed",
  cancelled: "Cancelled",
};

function scheduledStatusClass(status: ScheduledJob["status"]) {
  switch (status) {
    case "sent":
    case "scheduled":
      return "text-emerald-700";
    case "sending":
      return "text-black";
    case "partial":
      return "text-amber-700";
    case "failed":
      return "text-rose-600";
    case "cancelled":
      return "text-slate-400";
  }
}

function formatScheduledTime(timestamp: number) {
  return new Date(timestamp).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function ComposeDeliveryPanel({
  demoMode,
  queue,
  recipients,
  sending,
  canSend,
  canSchedule,
  subject,
  smtpSettings,
  onRequestSend,
  onStop,
  onSchedule,
  schedulerEnabled,
  scheduledJobs,
  onCancelSchedule,
}: {
  demoMode: boolean;
  queue: QueueItem[];
  recipients: Recipient[];
  sending: boolean;
  canSend: boolean;
  canSchedule: boolean;
  subject: string;
  smtpSettings?: PublicSmtpSettings | null;
  onRequestSend: () => void;
  onStop: () => void;
  onSchedule: () => void;
  schedulerEnabled: boolean;
  scheduledJobs: ScheduledJob[];
  onCancelSchedule: (id: string) => void;
}) {
  const completedCount = demoMode
    ? queue.length
    : queue.filter((item) => item.status === "sent" || item.status === "failed").length;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-semibold text-slate-900">{demoMode ? "Demo batch" : "Delivery queue"}</p>
          <p className="mt-1 text-xs text-slate-500">
            {demoMode ? "Same template, personalized for each contact" : "Sent one at a time to each client"}
          </p>
        </div>
        {sending ? <LoaderCircle className="animate-spin text-black" size={18} /> : <Clock3 size={17} className="text-slate-400" />}
      </div>
      {queue.length > 0 && (
        <>
          <div className="mt-4">
            <div className="mb-2 flex justify-between text-[11px] text-slate-500">
              <span>{demoMode ? "Simulation complete" : sending ? "Sending…" : "Queue complete"}</span>
              <span>{completedCount} / {queue.length}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-gray-1000 transition-all" style={{ width: `${(completedCount / queue.length) * 100}%` }} />
            </div>
          </div>
          <div className="mt-3 max-h-36 divide-y divide-slate-100 overflow-y-auto">
            {queue.slice(0, 6).map((item) => (
              <div className="flex items-center gap-2.5 py-2" key={item.recipient.id}>
                <span className="min-w-0 flex-1 truncate text-xs text-slate-600">{item.recipient.name || item.recipient.email}</span>
                <span className="min-w-0 truncate text-[10px] text-slate-400">{renderTokens(subject, item.recipient)}</span>
                <span className={`shrink-0 text-[10px] font-medium ${demoMode ? "text-amber-700" : item.status === "sent" ? "text-emerald-600" : item.status === "failed" ? "text-rose-600" : item.status === "sending" ? "text-black" : "text-slate-400"}`}>
                  {demoMode ? "Simulated · not sent" : item.status === "sending" ? "Sending" : item.status === "sent" ? "Sent" : item.status === "failed" ? "Failed" : "Queued"}
                </span>
              </div>
            ))}
            {queue.length > 6 && <p className="py-2 text-center text-[11px] text-slate-400">and {queue.length - 6} more</p>}
          </div>
        </>
      )}
      {!sending ? (
        <button
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-black px-4 py-3 text-sm font-semibold text-white shadow-sm shadow-gray-300 transition hover:bg-gray-900 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:shadow-none"
          disabled={!canSend}
          onClick={onRequestSend}
          type="button"
        >
          <Send size={16} /> {demoMode
            ? `Simulate batch · ${recipients.length} recipient${recipients.length === 1 ? "" : "s"}`
            : `Send to ${recipients.length} ${recipients.length === 1 ? "client" : "clients"}`}
        </button>
      ) : (
        <button className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white px-4 py-3 text-sm font-semibold text-rose-600 hover:bg-rose-50" onClick={onStop} type="button">
          <X size={16} /> Stop after current email
        </button>
      )}
      {!sending && schedulerEnabled && (
        <button
          className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:border-slate-100 disabled:bg-slate-50 disabled:text-slate-400"
          disabled={!canSchedule}
          onClick={onSchedule}
          type="button"
        >
          <CalendarClock size={16} /> Schedule this batch
        </button>
      )}
      {demoMode ? (
        <p className="mt-3 text-center text-[11px] leading-5 text-amber-700">Simulation only · no email is delivered.</p>
      ) : !smtpSettings ? (
        <p className="mt-3 text-center text-[11px] leading-5 text-amber-700">Connect an SMTP account before sending.</p>
      ) : null}
      {scheduledJobs.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-4">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-semibold text-slate-500">Scheduled sends</p>
            <span className="text-[10px] text-slate-400">{scheduledJobs.length}</span>
          </div>
          <ul className="mt-2 space-y-2">
            {scheduledJobs.slice(0, 4).map((job) => (
              <li className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2" key={job.id}>
                <Clock3 size={14} className="mt-0.5 shrink-0 text-slate-400" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={`shrink-0 text-xs font-medium ${scheduledStatusClass(job.status)}`}>
                      {SCHEDULED_STATUS_LABELS[job.status]}
                    </span>
                    <span className="min-w-0 truncate text-[11px] text-slate-500">
                      {formatScheduledTime(job.scheduledAt)}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-[11px] text-slate-400">
                    {job.deliveries.length} {job.deliveries.length === 1 ? "recipient" : "recipients"}
                    {job.lastError ? ` · ${job.lastError}` : ""}
                  </p>
                </div>
                {job.status === "scheduled" && (
                  <button
                    className="shrink-0 rounded-md px-1.5 py-1 text-[11px] font-semibold text-rose-600 hover:bg-rose-50"
                    onClick={() => onCancelSchedule(job.id)}
                    type="button"
                  >
                    Cancel
                  </button>
                )}
              </li>
            ))}
          </ul>
          {scheduledJobs.length > 4 && (
            <p className="mt-2 text-center text-[10px] text-slate-400">
              and {scheduledJobs.length - 4} more
            </p>
          )}
        </div>
      )}
    </section>
  );
}
