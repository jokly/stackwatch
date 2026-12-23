import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import { incomeOf, totalIncome, type Yield } from "./yield.ts";

const brought = (days: number, income: string, capitalDays: string | null): Yield => ({
  days,
  incomeUsd: decimal(income),
  capitalDaysUsd: capitalDays === null ? null : decimal(capitalDays),
});
const percent = (ratio: { toFixed(digits: number): string } | null | undefined) =>
  ratio?.toFixed(6) ?? null;

it("the APY is the average day, 365 times on top of each other", () => {
  // $1000 for 30 days brought $3: 0.01% a day, 1.0001^365 − 1.
  expect(percent(incomeOf(brought(30, "3", "30000")).apy)).toBe("0.037172");
  // A loss has one too; with nothing to earn on there is none.
  expect(percent(incomeOf(brought(30, "-3", "30000")).apy)).toBe("-0.035844");
  expect(incomeOf(brought(30, "0", "0")).apy).toBeNull();
});

it("there is no APY where a transfer is not written down, only the income", () => {
  expect(incomeOf(brought(7, "-1000", "10")).apy).toBeNull();
  // $1000 for 10 days, then $500 more came.
  expect(incomeOf(brought(10, "500", "10000")).apy).toBeNull();
});

it("together a large deposit weighs more than a small one, a week is the least there is", () => {
  const total = totalIncome([
    brought(30, "3", "30000"),
    // $10 at 0.1% a day.
    brought(10, "0.1", "100"),
    brought(6, "500", "1000"),
  ]);
  expect(total?.usd.toFixed()).toBe("3.1");
  expect(total?.days).toBe(30);
  // 3.1 / 30100 a day, not the middle of the two rates.
  expect(percent(total?.apy)).toBe("0.038305");
  expect(totalIncome([brought(6, "500", "1000")])).toBeNull();
});

it("what is not known to earn each day is in the income, not in the APY", () => {
  const total = totalIncome([brought(30, "3", "30000"), brought(30, "50", null)]);
  expect(total?.usd.toFixed()).toBe("53");
  expect(percent(total?.apy)).toBe("0.037172");
});
