import type { SentMailRecord, SentPeriod } from "../domain/mailer";
import { useGmailReplyCount } from "../hooks/useGmailReplyCount";
import { DashboardView } from "./DashboardView";

export function DashboardContainer({
  gmailAccount,
  demoMode,
  sentCount,
  sentPeriod,
  recentSent,
  onCompose,
  onReconnectGmail,
  onSentPeriodChange,
  onViewReplies,
  onViewSent,
}: {
  gmailAccount?: string;
  demoMode: boolean;
  sentCount: number;
  sentPeriod: SentPeriod;
  recentSent: SentMailRecord[];
  onCompose: () => void;
  onReconnectGmail: () => void;
  onSentPeriodChange: (period: SentPeriod) => void;
  onViewReplies: () => void;
  onViewSent: () => void;
}) {
  const repliesQuery = useGmailReplyCount(gmailAccount, recentSent, true);
  return (
    <DashboardView
      gmailAccount={gmailAccount}
      demoMode={demoMode}
      onCompose={onCompose}
      onReconnectGmail={onReconnectGmail}
      onRefreshReplies={() => void repliesQuery.refetch()}
      onSentPeriodChange={onSentPeriodChange}
      onViewReplies={onViewReplies}
      onViewSent={onViewSent}
      recentSent={recentSent}
      replyCount={gmailAccount ? repliesQuery.data ?? 0 : null}
      replyError={repliesQuery.error ? String(repliesQuery.error) : null}
      repliesLoading={Boolean(gmailAccount && repliesQuery.isLoading)}
      repliesRefreshing={repliesQuery.isFetching}
      sentCount={sentCount}
      sentPeriod={sentPeriod}
    />
  );
}
