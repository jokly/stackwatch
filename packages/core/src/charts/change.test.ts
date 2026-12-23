import { expect, it } from "vitest";
import { changeWindows, startsOf } from "./change.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16, 12, 5);

/** Each period with how long before the latest snapshot it starts, by snapshots taken that long ago. */
const starts = (...ago: number[]) =>
  startsOf(
    NOW,
    ago.map((time) => ({ takenAt: NOW - time })),
  ).map(({ period, takenAt }) => [period, NOW - takenAt]);

it("starts with the snapshots of a month, a week and a day ago, the longest first", () => {
  expect(starts(DAY, 7 * DAY, 30 * DAY)).toEqual([
    ["30d", 30 * DAY],
    ["7d", 7 * DAY],
    ["24h", DAY],
  ]);
});

it("without a snapshot that old there is no period", () => {
  expect(starts()).toEqual([]);
  expect(starts(DAY - 31 * MINUTE)).toEqual([]);
});

it("takes the snapshot closest to the time, also one a few seconds younger", () => {
  expect(starts(DAY + HOUR, DAY - 10_000, DAY - 20 * MINUTE)).toEqual([["24h", DAY - 10_000]]);
});

it("after a day without snapshots the week and the month take the one before it, the day none", () => {
  const gap = (ago: number) => [ago + DAY, ago - HOUR];
  expect(starts(...gap(DAY), ...gap(7 * DAY), ...gap(30 * DAY))).toEqual([
    ["30d", 31 * DAY],
    ["7d", 8 * DAY],
  ]);
  expect(starts(7 * DAY + 26 * HOUR)).toEqual([]);
});

it("asks for the snapshots it compares with, and few others", () => {
  expect(changeWindows(NOW).map(({ from: start, to }) => [NOW - start, NOW - to])).toEqual([
    [27 * HOUR, 23.5 * HOUR],
    [193 * HOUR, 167.5 * HOUR],
    [745 * HOUR, 719.5 * HOUR],
  ]);
});
