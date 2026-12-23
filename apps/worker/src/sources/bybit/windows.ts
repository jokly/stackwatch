import type { TimeWindow } from "@stackwatch/core/trades/tradeHistory";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** From `from` on, as much as Bybit gives at once. */
const window = (from: number, most: number, now: number): TimeWindow => ({
  from,
  to: Math.min(from + most, now),
});

/** The most trades and interest Bybit gives in one request. */
const WEEK = 7 * DAY;
/** Bybit keeps 2 years; an hour less, so that a slow request does not ask for more. */
const DEPTH = 730 * DAY - HOUR;
/** Asked for again each time: a trade may appear in the history a little after it was made. */
const LATE_TRADES = HOUR;

/** What trades to ask for next, when they are checked up to `syncedTo`. */
export function tradeWindow(syncedTo: number | null, now: number): TimeWindow {
  const oldest = now - DEPTH;
  return window(syncedTo === null ? oldest : Math.max(syncedTo - LATE_TRADES, oldest), WEEK, now);
}

/** The oldest interest to ask for: Earn tells of the last 3 months. */
export const earnSince = (now: number): number => now - 90 * DAY + HOUR;
/** There was no BYUSDT before December 2025; two years is as far as Bybit remembers. */
export const byusdtSince = (now: number): number => Math.max(Date.UTC(2025, 11, 1), now - DEPTH);

/** Bybit pays between 00:15 and 00:45 UTC: by one o'clock the day's interest is there. */
const paidDay = (at: number) => Math.floor((at - HOUR) / DAY);
/** Asked for again each time: some interest comes hours late. */
const LATE_INTEREST = DAY;

/** What interest to ask for next, from `oldest` on; null once a day is done. */
export function interestWindow(
  oldest: number,
  syncedTo: number | null,
  now: number,
): TimeWindow | null {
  if (syncedTo === null) return window(oldest, WEEK, now);
  if (paidDay(syncedTo) >= paidDay(now)) return null;
  return window(Math.max(syncedTo - LATE_INTEREST, oldest), WEEK, now);
}

/** Bybit takes less than 30 days of deposits and withdrawals at once. */
const MONTH = 29 * DAY;
/** Bybit began then; its documentation tells of no limit to the history. */
const MOVES_SINCE = Date.UTC(2018, 2, 1);
/** The last days are asked for again each time: a move still on its way ends a little later. */
const LATE_MOVES = 3 * DAY;

/**
 * How far the moves are loaded, and the oldest one still on its way: it is asked about again for as
 * long as Bybit gives at once.
 */
export type MovesCursor = { syncedTo: number; pendingSince: number | null };

// shortcut: a move on its way for longer than MONTH, or one Bybit's answer leaves out once, keeps its
// state; the state is all it is wrong in. When it matters: ask by the oldest one in the database.
export const isRechecked = (at: number, now: number): boolean => at >= now - MONTH;

/** What moves to ask for next. */
export function moveWindow(cursor: MovesCursor | null, now: number): TimeWindow {
  const pending = cursor?.pendingSince ?? null;
  const recheck = pending !== null && isRechecked(pending, now) ? pending : now;
  const from = Math.min(cursor?.syncedTo ?? MOVES_SINCE, now - LATE_MOVES, recheck);
  return window(Math.max(from, MOVES_SINCE), MONTH, now);
}
