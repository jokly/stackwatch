import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import { type Payout, payoutYield } from "./payout.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 12:00 UTC: the interest of this day is paid, at half past midnight. */
const NOW = Date.UTC(2026, 11, 16, 12);
const MIDNIGHT = NOW - 12 * HOUR;
const WEEK = { from: NOW - 7 * DAY, to: NOW, dated: false };

const paid = (daysAgo: number, qty: string, principal = "1000"): Payout => ({
  accountId: "bybit",
  protocol: "Easy Earn",
  asset: "BYUSDT",
  product: null,
  qty: decimal(qty),
  principal: decimal(principal),
  at: MIDNIGHT - daysAgo * DAY + HOUR / 2,
});
const days = (count: number) => Array.from({ length: count }, (_, i) => i);
const told = (payouts: Payout[], period = WEEK, syncedTo: number | null = NOW) => {
  const found = payoutYield({ daily: true, syncedTo }, payouts, period, decimal("1"));
  return (
    found && [found.days, found.incomeUsd.toFixed(), found.capitalDaysUsd?.toFixed() ?? "none"]
  );
};

it("a week is the seven last days of payment, whatever the hour", () => {
  const month = days(30).map((day) => paid(day, "0.1"));
  expect(told(month)).toEqual([7, "0.7", "7000"]);
  // Ten minutes past midnight today's interest is not paid yet: the week ends yesterday.
  const early = MIDNIGHT + HOUR / 6;
  expect(told(month.slice(1), { from: early - 7 * DAY, to: early, dated: false }, early)).toEqual([
    7,
    "0.7",
    "7000",
  ]);
});

it("interest paid in two parts a day was earned by the same money", () => {
  const halves = days(7).flatMap((day) => [paid(day, "0.06"), paid(day, "0.04", "1000.06")]);
  expect(told(halves)).toEqual([7, "0.7", "7000.42"]);
});

it("a coin in two products is the money of both", () => {
  const payouts = days(7).flatMap((day) =>
    ["1", "2"].map((product) => ({ ...paid(day, "0.1"), product })),
  );
  expect(told(payouts)).toEqual([7, "1.4", "14000"]);
});

it("a period with dates has the days between them, at any hour", () => {
  const month = days(30).map((day) => paid(day, "0.1"));
  const since = { from: Date.UTC(2026, 11, 1), dated: true };
  // 1 to 16 December; before one o'clock the last day is not there yet.
  for (const hour of [10, 14, 23])
    expect(told(month, { ...since, to: MIDNIGHT + hour * HOUR })?.[0]).toBe(16);
  expect(told(month, { ...since, to: MIDNIGHT + HOUR / 2 })?.[0]).toBe(15);
  // Not loaded yet: a day less, not one of November.
  expect(told(month, { ...since, to: NOW }, MIDNIGHT)?.[0]).toBe(15);
});

it("money put in on the way is no income and weighs from its day", () => {
  // $1000 for four days, then $3000 for three.
  const payouts = days(7).map((day) => (day < 3 ? paid(day, "0.3", "3000") : paid(day, "0.1")));
  expect(told(payouts)).toEqual([7, "1.3", "13000"]);
});

it("tells how many days there are when the deposit is younger than the period", () => {
  const young = days(3).map((day) => paid(day, "0.1"));
  expect(told(young)).toEqual([3, "0.3", "3000"]);
  expect(told([])).toEqual([0, "0", "0"]);
});

it("says nothing while the history loads, and forgives a day or two of failed syncs", () => {
  const month = days(30).map((day) => paid(day, "0.1"));
  expect(told(month, WEEK, null)).toBeNull();
  expect(told(month, WEEK, NOW - 20 * DAY)).toBeNull();
  // The week then ends with the last day that is loaded.
  expect(told(month.slice(2), WEEK, NOW - 2 * DAY)).toEqual([7, "0.7", "7000"]);
});
