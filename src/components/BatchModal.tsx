import { useState } from "react";
import { Layers, X } from "lucide-react";
import { BatchDetails } from "./BatchDetails";
import { RecipientEditor } from "./RecipientEditor";
import { FollowUpComposer } from "./FollowUpComposer";
import { formatReceivedAt } from "./replyFormatting";
import type { SentBatch } from "../domain/sentBatches";
import type { Recipient } from "../domain/mailer";

type BatchModalTab = "details" | "recipients" | "followup";

interface BatchModalProps {
  open: boolean;
  onClose: () => void;
  batch: SentBatch | null;
  audience: Recipient[];
  sending: boolean;
  onAddRecipient: (recipient: Recipient) => void;
  onUpdateRecipient: (recipient: Recipient) => void;
  onRemoveRecipient: (id: string) => void;
  onSendFollowUp: (draft: {
    subject: string;
    body: string;
    ccEmails: string[];
    bccEmails: string[];
    recipients: Recipient[];
  }) => Promise<void>;
}

const TABS: { id: BatchModalTab; label: string }[] = [
  { id: "details", label: "Details" },
  { id: "recipients", label: "Recipients" },
  { id: "followup", label: "Follow-up Email" },
];

export function BatchModal({
  open,
  onClose,
  batch,
  audience,
  sending,
  onAddRecipient,
  onUpdateRecipient,
  onRemoveRecipient,
  onSendFollowUp,
}: BatchModalProps) {
  const [activeTab, setActiveTab] = useState<BatchModalTab>("details");

  if (!open || !batch) {
    return null;
  }

  const headerSubject = batch.messages[0]?.subject || "(no subject)";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={onClose}
    >
      <div
        className="relative flex flex-col bg-white shadow-2xl rounded-xl border border-slate-200 w-[min(900px,90vw)] h-[85vh] max-h-[85vh]"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
              <Layers size={17} />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-semibold text-slate-900">{headerSubject}</h3>
              <p className="mt-0.5 text-xs text-slate-500">
                {batch.messages.length} recipient{batch.messages.length === 1 ? "" : "s"} ·{" "}
                {formatReceivedAt(batch.sentAt)}
              </p>
            </div>
          </div>
          <button
            aria-label="Close"
            className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900"
            onClick={onClose}
            type="button"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
            {TABS.map((tab) => (
              <button
                aria-pressed={activeTab === tab.id}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  activeTab === tab.id
                    ? "bg-black text-white"
                    : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                }`}
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                type="button"
              >
                {tab.label}
              </button>
            ))}
          </div>
          {batch.batchId && (
            <span className="hidden truncate text-[10px] text-slate-400 sm:block">
              Batch {batch.batchId}
            </span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {activeTab === "details" && <BatchDetails batch={batch} />}
          {activeTab === "recipients" && (
            <RecipientEditor
              batch={batch}
              audience={audience}
              onAdd={onAddRecipient}
              onUpdate={onUpdateRecipient}
              onRemove={onRemoveRecipient}
            />
          )}
          {activeTab === "followup" && (
            <FollowUpComposer
              batch={batch}
              audience={audience}
              sending={sending}
              onSend={(draft) => onSendFollowUp(draft)}
              onClose={onClose}
            />
          )}
        </div>
      </div>
    </div>
  );
}
