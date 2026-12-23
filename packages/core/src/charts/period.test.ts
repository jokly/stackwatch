import { expect, it } from "vitest";
import { period, pnlPeriod } from "./period.ts";
import { Refusal } from "../common/refusal.ts";

const DAY = 24 * 3_600_000;
const NOW = 100 * DAY;

it("the PnL is of 30 days up to now, or up to the end that is asked for", () => {
  expect(pnlPeriod({}, NOW)).toEqual({ from: 70 * DAY, to: NOW });
  expect(pnlPeriod({ to: 50 * DAY }, NOW)).toEqual({ from: 20 * DAY, to: 50 * DAY });
  expect(pnlPeriod({ from: 10 * DAY }, NOW)).toEqual({ from: 10 * DAY, to: NOW });
});

it("refuses a period with no time in it", () => {
  expect(() => period(5, 5)).toThrow(Refusal);
  expect(() => pnlPeriod({ from: NOW + DAY }, NOW)).toThrow(
    "The period has to start before it ends",
  );
});
