import type {
  GmailReplyFollowUpStatus,
  GmailReplyThread,
  SentMailRecord,
} from "./mailer";

export type GmailFollowUpCategory = "new" | "pending" | "ignored" | "all";
export type GmailFollowUpGroups = Record<GmailFollowUpCategory, GmailReplyThread[]>;

export interface GmailFollowUpBatch {
  id: string;
  batchId?: string;
  sentAt: number;
  threads: GmailReplyThread[];
}

function normalizeMessageId(messageId: string) {
  return messageId.trim().replace(/^<|>$/g, "").toLowerCase();
}

export function groupGmailFollowUps(
  threads: GmailReplyThread[],
  statuses: Record<string, GmailReplyFollowUpStatus>,
): GmailFollowUpGroups {
  const groups: GmailFollowUpGroups = { new: [], pending: [], ignored: [], all: [] };
  for (const thread of threads) {
    groups.all.push(thread);
    const latestMessage = thread.messages[thread.messages.length - 1];
    if (!latestMessage || latestMessage.isFromUser) continue;
    groups[statuses[thread.id] ?? "new"].push(thread);
  }
  return groups;
}

export function groupGmailFollowUpsByBatch(
  threads: GmailReplyThread[],
  sentMail: SentMailRecord[],
): GmailFollowUpBatch[] {
  const sentByMessageId = new Map(
    sentMail.map((record) => [normalizeMessageId(record.messageId), record]),
  );
  const batches = new Map<string, GmailFollowUpBatch>();

  for (const thread of threads) {
    const sentRecord = thread.messages
      .map((message) => message.messageId)
      .find((messageId) => messageId && sentByMessageId.has(normalizeMessageId(messageId)));
    const sentMessage = sentRecord
      ? sentByMessageId.get(normalizeMessageId(sentRecord))
      : undefined;
    const batchId = sentMessage?.batchId;
    const id = batchId
      ? `batch:${batchId}`
      : sentMessage
        ? `message:${sentMessage.messageId}`
        : `thread:${thread.id}`;
    let batch = batches.get(id);
    if (!batch) {
      batch = {
        id,
        batchId,
        sentAt: sentMessage?.sentAt ?? thread.receivedAt,
        threads: [],
      };
      batches.set(id, batch);
    } else {
      batch.sentAt = Math.min(batch.sentAt, sentMessage?.sentAt ?? thread.receivedAt);
    }
    batch.threads.push(thread);
  }

  return [...batches.values()].sort((first, second) => second.sentAt - first.sentAt);
}
