import type { SentMailRecord } from "./mailer";

export interface SentBatch {
  id: string;
  batchId?: string;
  sentAt: number;
  messages: SentMailRecord[];
}

export function groupSentMailByBatch(sentMail: SentMailRecord[]): SentBatch[] {
  const batchesById = new Map<string, SentBatch>();
  for (const message of sentMail) {
    const key = message.batchId ?? message.messageId;
    let batch = batchesById.get(key);
    if (!batch) {
      batch = { id: key, batchId: message.batchId, sentAt: message.sentAt, messages: [] };
      batchesById.set(key, batch);
    }
    batch.messages.push(message);
    if (message.sentAt < batch.sentAt) {
      batch.sentAt = message.sentAt;
    }
  }
  return [...batchesById.values()]
    .sort((first, second) => second.sentAt - first.sentAt)
    .map((batch) => ({
      ...batch,
      messages: [...batch.messages].sort((first, second) => first.sentAt - second.sentAt),
    }));
}
