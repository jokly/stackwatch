import type { HistoryPeriod } from "./history.ts";
import type { TimeWindow } from "../trades/tradeHistory.ts";

const DAY = 24 * 3_600_000;

/** What a bar of a chart is: a day, a week from Monday or a month, of UTC. */
export const BUCKET_UNITS = ["day", "week", "month"] as const;
export type BucketUnit = (typeof BUCKET_UNITS)[number];

/** Short periods by the day, the longest by the month: about 30 bars at most but in "All". */
export const UNITS: Record<HistoryPeriod, BucketUnit> = {
  "1W": "day",
  "1M": "day",
  "3M": "week",
  "1Y": "month",
  All: "month",
};
const COUNT: Record<HistoryPeriod, number> = {
  "1W": 7,
  "1M": 30,
  "3M": 13,
  "1Y": 12,
  All: Number.POSITIVE_INFINITY,
};

/** One bar: its time, the last one up to now. `day`: the first one, `2026-12-14`. */
export type Bucket = TimeWindow & { day: string };

function startOf(unit: BucketUnit, at: number): number {
  const time = new Date(at);
  const day = Date.UTC(time.getUTCFullYear(), time.getUTCMonth(), time.getUTCDate());
  if (unit === "day") return day;
  if (unit === "week") return day - ((time.getUTCDay() + 6) % 7) * DAY;
  return Date.UTC(time.getUTCFullYear(), time.getUTCMonth(), 1);
}

/** The start of the unit `steps` after the one that starts then. */
function shift(unit: BucketUnit, start: number, steps: number): number {
  if (unit === "day") return start + steps * DAY;
  if (unit === "week") return start + steps * 7 * DAY;
  const time = new Date(start);
  return Date.UTC(time.getUTCFullYear(), time.getUTCMonth() + steps, 1);
}

/**
 * The bars of a period that ends now, oldest first: the current day, week or month and those
 * before it. None starts before the one of `since`, the first data there is: a chart of a week
 * old portfolio has no empty month in front.
 */
export function bucketsOf(period: HistoryPeriod, now: number, since: number): Bucket[] {
  const unit = UNITS[period];
  const first = startOf(unit, Math.min(since, now));
  const buckets: Bucket[] = [];
  for (
    let from = startOf(unit, now);
    from >= first && buckets.length < COUNT[period];
    from = shift(unit, from, -1)
  )
    buckets.push({
      from,
      to: Math.min(shift(unit, from, 1), now),
      day: new Date(from).toISOString().slice(0, 10),
    });
  return buckets.toReversed();
}

/** Past it a step a day is more than a call has the CPU for, and a week tells enough. */
const DAILY = 90 * DAY;

/**
 * The times a growth is counted at, oldest first: the start, the end of each day (UTC) after it, or
 * of each week when there is more than 90 days, and the end.
 */
export function marksOf({ from, to }: TimeWindow): number[] {
  const unit = to - from > DAILY ? "week" : "day";
  const ends: number[] = [];
  for (let next = shift(unit, startOf(unit, from), 1); next <= to; next = shift(unit, next, 1))
    ends.push(next - 1);
  return [from, ...ends, to];
}
