import { expect, it } from "vitest";
import { historyRange } from "./history.ts";

const DAY = 24 * 3_600_000;
const LAST = Date.UTC(2026, 11, 16, 12, 5);

/** For a portfolio with this many days of snapshots: how many days are shown, and the step. */
function shown(period: Parameters<typeof historyRange>[0], days: number) {
  const { from, step } = historyRange(period, { first: LAST - days * DAY, last: LAST });
  return [(LAST - from) / DAY, step];
}

it("shows every snapshot of a week and a month, then one a day", () => {
  expect(shown("1W", 800)).toEqual([7, "snapshot"]);
  expect(shown("1M", 800)).toEqual([30, "snapshot"]);
  expect(shown("3M", 800)).toEqual([90, "day"]);
  expect(shown("1Y", 800)).toEqual([365, "day"]);
  expect(shown("All", 800)).toEqual([800, "day"]);
});

it("a young portfolio has every snapshot in the long periods too", () => {
  expect(shown("All", 30)).toEqual([30, "snapshot"]);
  expect(shown("1Y", 0)).toEqual([0, "snapshot"]);
  expect(shown("3M", 31)).toEqual([31, "day"]);
});
