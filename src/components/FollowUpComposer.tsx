import { useMemo, useState } from "react";
import { MailCheck, Plus, X } from "lucide-react";
import { toast } from "react-toastify";
import type { Recipient } from "../domain/mailer";
import { parseEmailAddressList } from "../domain/mailer";
import type { SentBatch } from "../domain/sentBatches";
import { RichTextEditor } from "./RichTextEditor";

export interface FollowUpDraft {
  subject: string;
  body: string;
  ccEmails: string[];
  bccEmails: string[];
  recipients: Recipient[];
}

interface FollowUpComposerProps {
  batch: SentBatch;
  audience: Recipient[];
  sending: boolean;
  onSend: (draft: FollowUpDraft) => Promise<void>;
  onClose: () => void;
}

function initialRecipients(batch: SentBatch, audience: Recipient[]): Recipient[] {
  const byEmail = new Map(audience.map((recipient) => [recipient.email.toLowerCase(), recipient]));
  const seen = new Set<string>();
  const result: Recipient[] = [];
  for (const message of batch.messages) {
    const key = message.recipientEmail.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(
      byEmail.get(key) ?? {
        id: crypto.randomUUID(),
        name: message.recipientName || message.recipientEmail,
        email: message.recipientEmail,
      },
    );
  }
  return result;
}

export function FollowUpComposer({
  batch,
  audience,
  sending,
  onSend,
  onClose,
}: FollowUpComposerProps) {
  const primaryMessage = batch.messages[0];
  const [subject, setSubject] = useState(primaryMessage?.subject ?? "");
  const [body, setBody] = useState(primaryMessage?.body ?? "");
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [recipients, setRecipients] = useState<Recipient[]>(() =>
    initialRecipients(batch, audience),
  );

  const availableContacts = useMemo(() => {
    const selectedEmails = new Set(recipients.map((recipient) => recipient.email.toLowerCase()));
    return audience.filter((recipient) => !selectedEmails.has(recipient.email.toLowerCase()));
  }, [audience, recipients]);

  const addRecipient = (email: string) => {
    const contact = audience.find((recipient) => recipient.email === email);
    if (!contact) return;
    setRecipients((current) => [...current, contact]);
  };

  const removeRecipient = (email: string) => {
    setRecipients((current) => current.filter((recipient) => recipient.email !== email));
  };

  const handleSend = async () => {
    if (!subject.trim() || !body.trim()) {
      toast.error("Add a subject and message before sending.");
      return;
    }
    if (recipients.length === 0) {
      toast.error("Add at least one recipient before sending.");
      return;
    }
    let ccEmails: string[];
    let bccEmails: string[];
    try {
      ccEmails = parseEmailAddressList(cc, "CC");
      bccEmails = parseEmailAddressList(bcc, "BCC");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
      return;
    }
    await onSend({
      subject: subject.trim(),
      body,
      ccEmails,
      bccEmails,
      recipients,
    });
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-xs font-semibold text-slate-500" htmlFor="follow-up-subject">
          Subject
        </label>
        <input
          className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
          id="follow-up-subject"
          onChange={(event) => setSubject(event.target.value)}
          placeholder="Subject"
          value={subject}
        />
      </div>

      <div>
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-500">Recipients</span>
          <span className="text-[11px] text-slate-400">{recipients.length} selected</span>
        </div>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {recipients.map((recipient) => (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-2.5 pr-1 text-xs text-slate-700"
              key={recipient.email}
            >
              {recipient.name || recipient.email}
              <button
                aria-label={`Remove ${recipient.email}`}
                className="rounded-full p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                onClick={() => removeRecipient(recipient.email)}
                type="button"
              >
                <X size={12} />
              </button>
            </span>
          ))}
          {recipients.length === 0 && (
            <span className="text-xs text-slate-400">No recipients selected</span>
          )}
        </div>
        {availableContacts.length > 0 && (
          <label className="relative mt-2 block">
            <Plus
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
              size={14}
            />
            <select
              aria-label="Add recipient from contacts"
              className="w-full appearance-none rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs text-slate-600 outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
              onChange={(event) => {
                addRecipient(event.target.value);
                event.target.value = "";
              }}
              value=""
            >
              <option value="">Add a contact…</option>
              {availableContacts.map((contact) => (
                <option key={contact.id} value={contact.email}>
                  {contact.name || contact.email}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold text-slate-500" htmlFor="follow-up-cc">
            CC
          </label>
          <input
            className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
            id="follow-up-cc"
            onChange={(event) => setCc(event.target.value)}
            placeholder="Separate with commas"
            value={cc}
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500" htmlFor="follow-up-bcc">
            BCC
          </label>
          <input
            className="mt-1 block w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
            id="follow-up-bcc"
            onChange={(event) => setBcc(event.target.value)}
            placeholder="Separate with commas"
            value={bcc}
          />
        </div>
      </div>

      <div>
        <RichTextEditor
          id="follow-up-body"
          label="Message"
          value={body}
          onChange={setBody}
          placeholder="Write your follow-up message…"
          disabled={sending}
          textareaClassName="h-48 w-full resize-y rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm leading-6 text-slate-700 outline-none focus:border-gray-500 focus:ring-4 focus:ring-gray-200"
        />
      </div>

      <div className="flex items-center justify-end gap-2">
        <button
          className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100"
          onClick={onClose}
          type="button"
        >
          Cancel
        </button>
        <button
          className="inline-flex items-center gap-2 rounded-xl bg-black px-4 py-2.5 text-sm font-semibold text-white hover:bg-gray-900 disabled:opacity-60"
          disabled={sending}
          onClick={() => void handleSend()}
          type="button"
        >
          <MailCheck size={15} />
          {sending ? "Sending…" : "Send follow-up"}
        </button>
      </div>
    </div>
  );
}
