import { expect, it } from "vitest";
import { byusdtSince, earnSince, interestWindow, moveWindow, tradeWindow } from "./windows.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16, 12);
/** By half past midnight the interest of a day is paid. */
const MIDNIGHT = NOW - 12 * HOUR;
const START = Date.UTC(2018, 2, 1);

/** The windows of a first load, one after another. */
function windowsOf(next: (syncedTo: number | null) => { from: number; to: number } | null) {
  const windows: { from: number; to: number }[] = [];
  let syncedTo: number | null = null;
  while (syncedTo !== NOW) {
    const window = next(syncedTo);
    if (!window) throw new Error("It has stopped before now");
    windows.push(window);
    syncedTo = window.to;
  }
  return windows;
}

it("loads two years of trades by a week at most, with no gap between the windows", () => {
  const windows = windowsOf((syncedTo) => tradeWindow(syncedTo, NOW));
  expect(windows[0]?.from).toBe(NOW - 730 * DAY + HOUR);
  expect(windows).toHaveLength(105);
  windows.forEach(({ from, to }, i) => {
    expect(to - from).toBeLessThanOrEqual(7 * DAY);
    expect(from).toBeLessThanOrEqual(windows[i - 1]?.to ?? from);
  });
});

it("an hour later asks for the last two hours: a trade may be late", () => {
  expect(tradeWindow(NOW - HOUR, NOW)).toEqual({ from: NOW - 2 * HOUR, to: NOW });
});

const next = (syncedTo: number, now: number) => interestWindow(byusdtSince(now), syncedTo, now);
it("asks for interest once a day, after the payment, and again for the day before", () => {
  const evening = MIDNIGHT - 3 * HOUR;
  expect(next(evening, MIDNIGHT + HOUR / 2)).toBeNull();
  const now = MIDNIGHT + HOUR + 1;
  expect(next(evening, now)).toEqual({ from: evening - DAY, to: now });
  expect(next(now, NOW)).toBeNull();
});

it("loads the interest from as far as there can be any", () => {
  const byusdt = windowsOf((syncedTo) => interestWindow(byusdtSince(NOW), syncedTo, NOW));
  expect(byusdt[0]?.from).toBe(Date.UTC(2025, 11, 1));
  const earn = windowsOf((syncedTo) => interestWindow(earnSince(NOW), syncedTo, NOW));
  expect(earn[0]?.from).toBe(NOW - 90 * DAY + HOUR);
});

it("the first load of moves starts when Bybit did, 29 days a window", () => {
  expect(moveWindow(null, NOW)).toEqual({ from: START, to: START + 29 * DAY });
  const cursor = { syncedTo: START + 29 * DAY, pendingSince: null };
  expect(moveWindow(cursor, NOW)).toEqual({ from: START + 29 * DAY, to: START + 58 * DAY });
});

it("a move still on its way is asked about again, for at most 29 days", () => {
  const again = (pendingSince: number | null) =>
    moveWindow({ syncedTo: NOW - DAY, pendingSince }, NOW);
  expect(again(null)).toEqual({ from: NOW - 3 * DAY, to: NOW });
  expect(again(NOW - 10 * DAY)).toEqual({ from: NOW - 10 * DAY, to: NOW });
  expect(again(NOW - 40 * DAY)).toEqual({ from: NOW - 3 * DAY, to: NOW });
});
