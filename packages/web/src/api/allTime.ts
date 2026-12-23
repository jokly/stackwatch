/**
 * What reads the whole history is asked for at most once an hour and on "Refresh", not every 5
 * minutes (`cloudflare.md`).
 */
export const ALL_TIME = { refetchInterval: false, staleTime: 60 * 60_000 } as const;
