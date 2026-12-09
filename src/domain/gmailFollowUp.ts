import type {
  GmailReplyFollowUpStatus,
  GmailReplyThread,
} from "./mailer";

export type GmailFollowUpCategory = "new" | "pending" | "ignored" | "all";
export type GmailFollowUpGroups = Record<GmailFollowUpCategory, GmailReplyThread[]>;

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
