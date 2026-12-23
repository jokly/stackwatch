import { expect, it } from "vitest";
import { type Decimal, decimal } from "../common/decimal.ts";
import { type Mark, performanceOf, stepsOf, type TradeSum } from "./performance.ts";
import type { Yield } from "../deposits/yield.ts";

const DAY = 24 * 3_600_000;
const AAVE = { accountId: "evm:0x1", protocol: "Aave", asset: "USDC" };

/** A day of a portfolio: its total, the coins of it and their total PnL. `pnl` null: not counted. */
type Day = {
  total: string;
  coins?: string;
  pnl?: string | null;
  btc?: string | null;
  /** The coins the PnL is without. */
  unpriced?: string[];
  debts?: string;
};
const mark = (
  { total, coins = "0", pnl = "0", btc = null, unpriced = [], debts = "0" }: Day,
  day: number,
) => {
  const priced = decimal(coins).div(total);
  return {
    snapshot: {
      takenAt: day * DAY,
      status: "ok",
      totalUsd: decimal(total),
      accounts: null,
      exchangesRead: true,
      positions: [],
      btcUsd: btc === null ? null : decimal(btc),
      ethUsd: null,
    },
    pnl: pnl === null ? null : { ...all(decimal(pnl)), unrealizedUsd: decimal("0") },
    kinds: {
      coins: priced,
      idle: decimal("1").minus(priced),
      deposits: ZERO,
      debts: decimal(debts),
    },
    unpriced,
  } satisfies Mark;
};
const ZERO = decimal("0");
const all = (usd: Decimal) => ({ totalUsd: usd, realizedUsd: usd });
const income = (usd: string): Yield => ({
  days: 1,
  incomeUsd: decimal(usd),
  capitalDaysUsd: null,
});
const trade = (day: number, side: TradeSum["side"], qty: string, price: string): TradeSum => ({
  asset: "BTC",
  side,
  qty: decimal(qty),
  priceUsd: decimal(price),
  at: day * DAY,
});

/** Each line in percents, `null` where it has no point, `|` before one that starts anew. */
function linesOf(days: Day[], trades: TradeSum[] = [], stables: string[] = []) {
  const marks = days.map(mark);
  const steps = stepsOf(marks).map((step, i) => ({
    step,
    yields: stables[i] ? [{ deposit: AAVE, brought: income(stables[i]) }] : [],
  }));
  const points = performanceOf(marks, steps, trades);
  const line = (name: "portfolio" | "coins" | "btc") =>
    points
      .map((point) => {
        const at = point[name]?.times(100).toFixed(2) ?? "null";
        return name !== "btc" && point.breaks.includes(name) ? `| ${at}` : at;
      })
      .join(" ");
  return { portfolio: line("portfolio"), coins: line("coins"), btc: line("btc") };
}

it("grows by what was earned, of the money there was and what came", () => {
  // $1000 put in, $153 earned: 153 / 23800.
  expect(
    linesOf([
      { total: "22800", coins: "10000", pnl: "0" },
      { total: "23953", coins: "10153", pnl: "153" },
    ]),
  ).toMatchObject({ portfolio: "0.00 0.64", coins: "0.00 1.53" });
});

it("multiplies the steps, and the income of the deposits is only the portfolio's", () => {
  // 1.1 × 1.1 and 1.05 × (1 + 110 / 2100).
  expect(
    linesOf(
      [
        { total: "2000", coins: "500", pnl: "0" },
        { total: "2100", coins: "550", pnl: "50" },
        { total: "2210", coins: "605", pnl: "105" },
      ],
      [],
      ["50", "55"],
    ),
  ).toMatchObject({ portfolio: "0.00 5.00 10.50", coins: "0.00 10.00 21.00" });
});

it("is not moved by money put in, taken out or put into coins, but by the fee", () => {
  expect(
    linesOf(
      [
        { total: "1000", coins: "400" },
        // $5000 put in.
        { total: "6000", coins: "400" },
        // Nearly all taken out.
        { total: "500", coins: "400" },
        // $100 of dollars into BTC, no fee.
        { total: "500", coins: "500" },
        // The same back, for $1: −1 / 500.
        { total: "499", coins: "400", pnl: "-1" },
      ],
      [trade(2.5, "buy", "1", "100"), trade(3.5, "sell", "1", "100")],
    ),
  ).toMatchObject({
    portfolio: "0.00 0.00 0.00 0.00 -0.20",
    coins: "0.00 0.00 0.00 0.00 -0.20",
  });
});

const week = (coins: string): Day[] => [
  { total: "20000", coins, pnl: "0" },
  { total: "20500", coins, pnl: "500" },
];
it("counts coins bought and sold within a step by the most money there was in them", () => {
  const bought = trade(0.2, "buy", "1", "10000");
  const sold = trade(0.8, "sell", "1", "10500");
  // 500 / (500 + 10000), not 500 / 500.
  expect(linesOf(week("500"), [bought, sold]).coins).toBe("0.00 4.76");
  // From nothing to nothing: 500 / 10000.
  expect(linesOf(week("0"), [bought, sold]).coins).toBe("0.00 5.00");
  // A reward costs nothing: 500 / 500.
  expect(linesOf(week("500"), [{ ...bought, side: "reward" }]).coins).toBe("0.00 100.00");
  // Sold first and bought back: no more money in it than there was, 500 / 10000.
  expect(
    linesOf(week("10000"), [trade(0.2, "sell", "1", "10000"), trade(0.8, "buy", "1", "9500")])
      .coins,
  ).toBe("0.00 5.00");
  // Only bought: the ends tell it all, 500 / (500 + 10000).
  expect(
    linesOf(
      [
        { total: "20000", coins: "500", pnl: "0" },
        { total: "20500", coins: "11000", pnl: "500" },
      ],
      [bought],
    ).coins,
  ).toBe("0.00 4.76");
});

it("starts the coins with the first purchase and keeps them level once they are sold", () => {
  expect(
    linesOf([
      { total: "1000" },
      { total: "1000" },
      { total: "1010", coins: "110", pnl: "10" },
      { total: "1010", pnl: "10" },
      { total: "1010", pnl: "10" },
    ]).coins,
  ).toBe("null 0.00 10.00 10.00 10.00");
});

it("passes over a snapshot that is not counted, and one where a coin has lost its price", () => {
  expect(
    linesOf([
      { total: "100", coins: "100", pnl: "0" },
      { total: "110", coins: "110", pnl: null },
      // Without the $50 of GIFT and the $30 it had gained.
      { total: "60", coins: "60", pnl: "-20", unpriced: ["GIFT"] },
      { total: "120", coins: "120", pnl: "20" },
    ]),
  ).toMatchObject({ portfolio: "0.00 null null 20.00", coins: "0.00 null null 20.00" });
});

it("breaks the line where a price is gone for good, and goes on as high as it was", () => {
  expect(
    linesOf([
      { total: "100", coins: "100", pnl: "0" },
      { total: "110", coins: "110", pnl: "10" },
      { total: "50", coins: "50", pnl: "-20", unpriced: ["GIFT"] },
      { total: "55", coins: "55", pnl: "-15", unpriced: ["GIFT"] },
    ]),
  ).toMatchObject({ portfolio: "0.00 10.00 | 10.00 21.00", coins: "0.00 10.00 | 10.00 21.00" });
});

it.each([1, 2, 5])("counts the growth of %i days without a price once it is back", (days) => {
  const without = Array.from({ length: days }, (_, day): Day => ({
    total: String(900 + day * 100),
    pnl: String(day * 100 - 50),
    unpriced: day === 3 ? ["GIFT", "OLD"] : ["GIFT"],
  }));
  expect(
    linesOf([
      { total: "1000", pnl: "0" },
      ...without,
      { total: "1300", pnl: "300" },
      { total: "1300", pnl: "300" },
    ]).portfolio,
  ).toBe(["0.00", ...without.map(() => "null"), "30.00", "30.00"].join(" "));
});

const day = (i: number): Day => ({ total: String(100 + i), pnl: String(i) });
it("does not pass over days with more prices than at the start of a step", () => {
  // Without a price on the first day and on day 25 again, not on the 24 between: $1 a day.
  const { portfolio } = linesOf([
    { ...day(0), unpriced: ["GIFT"] },
    ...Array.from({ length: 24 }, (_, i) => day(i)),
    { ...day(0), unpriced: ["GIFT"] },
    day(24),
  ]);
  const between = Array.from({ length: 24 }, (_, i) => `${i}.00`);
  expect(portfolio).toBe(["null", ...between, "null", "24.00"].join(" "));
});

it("does not pass over days with other prices missing", () => {
  expect(
    linesOf([
      { total: "100", pnl: "0", unpriced: ["GIFT"] },
      { total: "100", pnl: "0", unpriced: ["OLD"] },
      { total: "110", pnl: "10", unpriced: ["OLD"] },
      { total: "100", pnl: "50", unpriced: ["GIFT"] },
    ]).portfolio,
  ).toBe("null 0.00 10.00 null");
});

const flat = (debts: string): Day[] => [
  { total: "500", coins: "0", pnl: "0", debts },
  { total: "500", coins: "0", pnl: "500", debts },
];
it("counts money that came for the coins and left within a step for the portfolio too", () => {
  const trades = [trade(0.2, "buy", "1", "10000"), trade(0.8, "sell", "1", "10500")];
  // 500 / 10000, not 500 / 500.
  expect(linesOf(flat("0"), trades)).toMatchObject({ portfolio: "0.00 5.00", coins: "0.00 5.00" });
  // Crumbs of a debt are none.
  expect(linesOf(flat("-0.001"), trades).portfolio).toBe("0.00 5.00");
  // Bought with a loan: it is the portfolio's own $500 that earned.
  expect(linesOf(flat("-0.1"), trades).portfolio).toBe("0.00 100.00");
});

it("takes crumbs for nothing: a reward on top of them is unknown, not a rise of thousands", () => {
  expect(
    linesOf([
      { total: "1000", coins: "100", pnl: "0" },
      { total: "1000", coins: "0.01", pnl: "0" },
      // The crumbs have moved by half.
      { total: "1000", coins: "0.015", pnl: "0.005" },
      { total: "1050", coins: "50.015", pnl: "50.005" },
      { total: "1055", coins: "55.0165", pnl: "55.0065" },
    ]).coins,
  ).toBe("0.00 0.00 0.00 | 0.00 10.00");
});

it("breaks where more was lost than there was, and goes on from the level before", () => {
  expect(
    linesOf([
      { total: "100", pnl: "0" },
      { total: "110", pnl: "10" },
      { total: "-40", pnl: "-140", debts: "-2" },
      { total: "100", pnl: "-140" },
      { total: "110", pnl: "-130" },
    ]).portfolio,
  ).toBe("0.00 10.00 | 10.00 10.00 21.00");
});

it("has no place for a debt larger than what is held", () => {
  expect(
    linesOf([
      { total: "-100", pnl: "0" },
      { total: "-50", pnl: "50" },
      { total: "100", pnl: "50" },
      { total: "150", pnl: "100" },
    ]).portfolio,
  ).toBe("null 0.00 0.00 50.00");
});

it("compares with the first price there is", () => {
  expect(
    linesOf([
      { total: "100", btc: null },
      { total: "100", btc: "80000" },
      { total: "100", btc: null },
      { total: "100", btc: "100000" },
    ]).btc,
  ).toBe("null 0.00 null 25.00");
});
