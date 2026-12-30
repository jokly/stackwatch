import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import type { Order } from "../trades/order.ts";
import {
  lastPeriod,
  type PricePoint,
  wholeSteps,
  windowOf,
  windowOfGone,
  withTrades,
} from "./prices.ts";

const DAY = 24 * 3_600_000;
const START = Date.UTC(2026, 0, 1);
const pointOn = (day: number): PricePoint => ({
  at: START + day * DAY,
  priceUsd: decimal("10"),
  candle: null,
});
const order = (id: number, day: number, side: Order["side"]): Order => ({
  id,
  source: "bybit",
  at: START + day * DAY,
  asset: "SOL",
  side,
  qty: decimal("1"),
  priceUsd: decimal("10"),
  quoteAsset: "USDT",
  valueUsd: decimal("10"),
  feeQty: decimal("0"),
  feeAsset: "USDT",
  feeUsd: decimal("0"),
  executions: 1,
});

it("puts an order at the last price before it, and leaves rewards out", () => {
  const points = [0, 1, 2].map(pointOn);
  const orders = [
    order(1, 0, "buy"),
    order(2, 0.99, "sell"),
    order(3, 1, "buy"),
    order(4, 1.5, "reward"),
    order(5, 2.9, "buy"),
  ];
  expect(withTrades(points, orders).map(({ trades }) => trades.map(({ id }) => id))).toEqual([
    [1, 2],
    [3],
    [5],
  ]);
});

it("the trades are asked for to the end of the last candle, or to now after the last price of a line", () => {
  const now = START + 9 * DAY;
  const points = [0, 1, 2].map(pointOn);
  expect(windowOf(points, "3M", now)).toEqual({ from: START, to: now });
  const candle = { openUsd: decimal("1"), highUsd: decimal("1"), lowUsd: decimal("1") };
  const candles = points.map((point) => ({ ...point, candle }));
  expect(windowOf(candles, "3M", now)).toEqual({ from: START, to: START + 3 * DAY });
});

it("the candles are asked for from the start of the one the period begins in", () => {
  const now = START + 100.4 * DAY;
  expect(wholeSteps("3M", now)).toEqual({ from: START + 10 * DAY, to: now });
  expect(wholeSteps("All", now)).toEqual({ from: 0, to: now });
});

it("a coin that is traded has no other window than the period up to now", () => {
  expect(windowOfGone(pointOn(100), "3M", START + 101.9 * DAY)).toBeNull();
});

it("the period of a coin that is gone ends with its last price", () => {
  // Three months of days before the week that began on day 200, and that week.
  expect(windowOfGone(pointOn(200), "3M", START + 400 * DAY)).toEqual({
    from: START + (200 + 7 - 90 - 7) * DAY,
    to: START + 207 * DAY,
  });
  const points = Array.from({ length: 94 }, (_, i) => pointOn(110 + i));
  const kept = lastPeriod(points, "3M");
  expect([kept.length, kept[0]?.at, kept.at(-1)?.at]).toEqual([
    90,
    START + 114 * DAY,
    START + 203 * DAY,
  ]);
});
