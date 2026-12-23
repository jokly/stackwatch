import type { SnapshotTotal } from "../portfolio/snapshot.ts";
import type { TimeWindow } from "../trades/tradeHistory.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export const CHANGE_PERIODS = ["24h", "7d", "30d"] as const;
export type ChangePeriod = (typeof CHANGE_PERIODS)[number];

/** A snapshot comes some seconds off its time, or when somebody asks for one. */
const YOUNGER = HOUR / 2;
/**
 * What a change is counted from. `older`: how much more than `ago` the snapshot may be when the
 * Worker missed some. Over a week a lost day is forgiven, over a day it would be another number.
 */
const PERIODS: Record<ChangePeriod, { ago: number; older: number }> = {
  "24h": { ago: DAY, older: 3 * HOUR },
  "7d": { ago: 7 * DAY, older: 25 * HOUR },
  "30d": { ago: 30 * DAY, older: 25 * HOUR },
};

function windowOf(period: ChangePeriod, now: number): TimeWindow {
  const { ago, older } = PERIODS[period];
  return { from: now - ago - older, to: now - ago + YOUNGER };
}

/** Where `startsOf` looks for the snapshots to compare the one taken `now` with. */
export const changeWindows = (now: number): TimeWindow[] =>
  CHANGE_PERIODS.map((period) => windowOf(period, now));

/**
 * The time of the snapshot each period up to the `latest` one starts with, the longest period
 * first. One there is no snapshot from that time for is left out. `earlier`: those in the
 * `changeWindows`.
 */
export function startsOf(
  latest: number,
  earlier: Pick<SnapshotTotal, "takenAt">[],
): { period: ChangePeriod; takenAt: number }[] {
  return CHANGE_PERIODS.toReversed().flatMap((period) => {
    const { from, to } = windowOf(period, latest);
    const at = latest - PERIODS[period].ago;
    const [closest] = earlier
      .map(({ takenAt }) => takenAt)
      .filter((takenAt) => takenAt >= from && takenAt <= to)
      .toSorted((a, b) => Math.abs(a - at) - Math.abs(b - at));
    return closest === undefined ? [] : [{ period, takenAt: closest }];
  });
}
