const GMAIL_REPLY_REFRESH_INTERVAL = 5 * 60 * 1_000;

export const gmailReplyQueryOptions = {
  staleTime: GMAIL_REPLY_REFRESH_INTERVAL,
  gcTime: 30 * 60 * 1_000,
  refetchInterval: GMAIL_REPLY_REFRESH_INTERVAL,
  refetchOnWindowFocus: false,
  refetchOnReconnect: false,
} as const;
