import { useState } from "react";
import type { GmailReply, Recipient } from "../domain/mailer";

export function useReplyFollowUp({
  clearSelection,
  setDraftSubject,
  setDraftBody,
  setDraftCc,
  setDraftBcc,
  setSelectedTemplateId,
  setActiveSection,
}: {
  clearSelection: () => void;
  setDraftSubject: (subject: string) => void;
  setDraftBody: (body: string) => void;
  setDraftCc: (recipients: string) => void;
  setDraftBcc: (recipients: string) => void;
  setSelectedTemplateId: (id: string) => void;
  setActiveSection: (section: "compose") => void;
}) {
  const [recipient, setRecipient] = useState<Recipient | null>(null);

  const begin = (reply: GmailReply) => {
    clearSelection();
    setRecipient({ id: reply.id, name: reply.fromName, email: reply.fromEmail });
    const subject = reply.subject.trim();
    setDraftSubject(subject ? (/^re:/i.test(subject) ? subject : `Re: ${subject}`) : "");
    setDraftBody("");
    setDraftCc("");
    setDraftBcc("");
    setSelectedTemplateId("");
    setActiveSection("compose");
  };

  return { recipient, begin, clear: () => setRecipient(null) };
}
