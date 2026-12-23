import type { TimeWindow } from "../trades/tradeHistory.ts";

const DAY = 24 * 3_600_000;

/** What the value is shown over, to the latest snapshot. */
export const HISTORY_PERIODS = ["1W", "1M", "3M", "1Y", "All"] as const;
export type HistoryPeriod = (typeof HISTORY_PERIODS)[number];

const DAYS: Record<HistoryPeriod, number> = {
  "1W": 7,
  "1M": 30,
  "3M": 90,
  "1Y": 365,
  All: Number.POSITIVE_INFINITY,
};

/** The period that ends now; of "All", from the beginning of time. */
export const upTo = (period: HistoryPeriod, now: number): TimeWindow => ({
  from: Math.max(0, now - DAYS[period] * DAY),
  to: now,
});

/** `step`: every snapshot there is, or the last one of each day (UTC). */
export type HistoryRange = { from: number; step: "snapshot" | "day" };

/**
 * A year of hourly snapshots is too much to draw, so past a month there is one a day. It is the
 * time there are snapshots of that counts: a portfolio a day old has a line in "All" too.
 */
export function historyRange(
  period: HistoryPeriod,
  taken: { first: number; last: number },
): HistoryRange {
  const from = Math.max(taken.first, taken.last - DAYS[period] * DAY);
  return { from, step: taken.last - from > DAYS["1M"] * DAY ? "day" : "snapshot" };
}
