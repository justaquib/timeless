import type { GmailReply, SentMailRecord } from "../domain/mailer";
import { useGmailReplies } from "../hooks/useGmailReplies";
import { RepliesView } from "./RepliesView";

export function RepliesContainer({
  gmailAccount,
  sentMail,
  onConnect,
  onReconnect,
  onFollowUp,
}: {
  gmailAccount?: string;
  sentMail: SentMailRecord[];
  onConnect: () => void;
  onReconnect: () => void;
  onFollowUp: (reply: GmailReply) => void;
}) {
  const repliesQuery = useGmailReplies(gmailAccount, sentMail, Boolean(gmailAccount));
  return (
    <RepliesView
      connected={Boolean(gmailAccount)}
      error={repliesQuery.error ? String(repliesQuery.error) : null}
      loading={repliesQuery.isFetching}
      onConnect={onConnect}
      onReconnect={onReconnect}
      onFollowUp={onFollowUp}
      onRefresh={() => void repliesQuery.refetch()}
      replies={repliesQuery.data ?? []}
    />
  );
}
