import { useEffect, useMemo, useRef } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { googleClientId, googleClientSecret } from "../config";
import type {
  GmailReplyFetchResult,
  GmailReplyFollowUpStatus,
  SentMailRecord,
} from "../domain/mailer";
import { getGmailReplies, setGmailReplyStatus } from "../services/mailerApi";
import { gmailReplyQueryOptions } from "./gmailReplyQueryOptions";

const ALL_HISTORY_CACHE_SCOPE = 0;

export function useGmailReplies(
  gmailAccountEmail: string | undefined,
  sentMail: SentMailRecord[],
  enabled: boolean,
) {
  const queryClient = useQueryClient();
  const accountMessages = useMemo(
    () => sentMail.filter(
      (message) => message.fromEmail.toLowerCase() === gmailAccountEmail?.toLowerCase(),
    ),
    [gmailAccountEmail, sentMail],
  );
  const sentMessageIds = useMemo(
    () => accountMessages.map((message) => message.messageId),
    [accountMessages],
  );
  const earliestSentAt = useMemo(
    () => accountMessages.reduce(
      (earliest, message) => Math.min(earliest, Math.floor(message.sentAt / 1_000)),
      Number.POSITIVE_INFINITY,
    ),
    [accountMessages],
  );
  const earliestSentAtSeconds = Number.isFinite(earliestSentAt) ? earliestSentAt : 0;
  const forceRefresh = useRef(false);
  const hasLoaded = useRef(false);
  const staleCacheRefreshKey = useRef<string | null>(null);
  const archiveQueryIdentity = JSON.stringify([gmailAccountEmail, sentMessageIds]);
  const queryKey = ["gmail-replies", gmailAccountEmail, sentMessageIds] as const;

  const query = useQuery({
    queryKey,
    queryFn: async () => {
      const result = sentMessageIds.length
        ? await getGmailReplies({
            clientId: googleClientId,
            clientSecret: googleClientSecret,
            accountEmail: gmailAccountEmail ?? "",
            sentMessageIds,
            cacheScope: ALL_HISTORY_CACHE_SCOPE,
            earliestSentAt: earliestSentAtSeconds,
            forceRefresh: forceRefresh.current || hasLoaded.current,
          })
        : {
            threads: [],
            followUpStatuses: {},
            cacheWarning: null,
            refreshNeeded: false,
          };
      hasLoaded.current = true;
      return result;
    },
    enabled: Boolean(gmailAccountEmail) && enabled && isTauri(),
    retry: false,
    refetchOnMount: false,
    ...gmailReplyQueryOptions,
  });
  if (query.data) hasLoaded.current = true;

  const refresh = async () => {
    forceRefresh.current = true;
    try {
      return await query.refetch();
    } finally {
      forceRefresh.current = false;
    }
  };

  const updateFollowUpStatus = async (
    threadId: string,
    status: GmailReplyFollowUpStatus | null,
  ) => {
    if (!gmailAccountEmail) return;
    await setGmailReplyStatus({ accountEmail: gmailAccountEmail, threadId, status });
    const updatedAt = queryClient.getQueryState(queryKey)?.dataUpdatedAt;
    queryClient.setQueryData<GmailReplyFetchResult>(queryKey, (current) => {
      if (!current) return current;
      const followUpStatuses = { ...current.followUpStatuses };
      if (status) followUpStatuses[threadId] = status;
      else delete followUpStatuses[threadId];
      return { ...current, followUpStatuses };
    }, { updatedAt });
  };

  useEffect(() => {
    staleCacheRefreshKey.current = null;
  }, [archiveQueryIdentity]);

  useEffect(() => {
    if (
      !query.data?.refreshNeeded
      || query.isFetching
      || !enabled
      || staleCacheRefreshKey.current === archiveQueryIdentity
    ) {
      return;
    }
    staleCacheRefreshKey.current = archiveQueryIdentity;
    void refresh();
  }, [archiveQueryIdentity, enabled, query.data?.refreshNeeded, query.isFetching]);

  return { ...query, refresh, updateFollowUpStatus };
}
