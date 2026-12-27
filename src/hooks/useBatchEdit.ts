import { useCallback } from "react";
import { useMailerStore } from "../store/mailerStore";
import type { SentBatch } from "../domain/sentBatches";

interface UseBatchEditInput {
  selectedIds: string[];
  toggleRecipient: (id: string) => void;
  setDraftSubject: (value: string) => void;
  setDraftBody: (value: string) => void;
  onOpenCompose: () => void;
}

export function useBatchEdit({
  selectedIds,
  toggleRecipient,
  setDraftSubject,
  setDraftBody,
  onOpenCompose,
}: UseBatchEditInput) {
  const addRecipients = useMailerStore((state) => state.addRecipients);

  return useCallback(
    (batch: SentBatch) => {
      const store = useMailerStore.getState();
      const knownEmails = new Set(store.recipients.map((recipient) => recipient.email.toLowerCase()));
      const missing = batch.messages
        .map((message) => ({
          id: crypto.randomUUID(),
          name: message.recipientName || message.recipientEmail,
          email: message.recipientEmail,
        }))
        .filter((recipient) => !knownEmails.has(recipient.email.toLowerCase()));
      if (missing.length) {
        addRecipients(missing);
      }

      const seenEmails = new Set<string>();
      for (const message of batch.messages) {
        const emailKey = message.recipientEmail.toLowerCase();
        if (seenEmails.has(emailKey)) continue;
        seenEmails.add(emailKey);
        const recipient = useMailerStore
          .getState()
          .recipients.find((item) => item.email.toLowerCase() === emailKey);
        if (recipient && !selectedIds.includes(recipient.id)) {
          toggleRecipient(recipient.id);
        }
      }

      const firstMessage = batch.messages[0];
      if (firstMessage) {
        setDraftSubject(firstMessage.subject);
        setDraftBody(firstMessage.body ?? "");
      }
      onOpenCompose();
    },
    [
      addRecipients,
      selectedIds,
      toggleRecipient,
      setDraftSubject,
      setDraftBody,
      onOpenCompose,
    ],
  );
}
