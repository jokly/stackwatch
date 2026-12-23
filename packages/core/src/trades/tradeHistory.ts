const HOUR = 3_600_000;

export type TimeWindow = { from: number; to: number };

/** Two hourly syncs may fail before the history counts as behind. */
const FRESH = 3 * HOUR;

/**
 * How far several histories are loaded together: as far as the one furthest behind, null while one of
 * them cannot tell. With none of them nothing is missing, whatever the time.
 */
export const loadedTo = (each: (number | null)[]): number | null =>
  each.reduce<number | null>(
    (least, one) => (least === null || one === null ? null : Math.min(least, one)),
    Number.MAX_SAFE_INTEGER,
  );

/**
 * Until then the average prices and the PnL are made of a part of the trades. A history that fell
 * behind is loading again.
 */
export const isHistoryComplete = (syncedTo: number | null, now: number): boolean =>
  syncedTo !== null && now - syncedTo < FRESH;
