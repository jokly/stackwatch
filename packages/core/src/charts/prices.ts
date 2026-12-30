import type { Decimal } from "../common/decimal.ts";
import type { Order } from "../trades/order.ts";
import type { Side } from "../trades/trade.ts";
import type { TimeWindow } from "../trades/tradeHistory.ts";
import { type HistoryPeriod, upTo } from "./history.ts";

const HOUR = 3_600_000;
/** In milliseconds. */
export const STEPS = { "1h": HOUR, "4h": 4 * HOUR, "1d": 24 * HOUR, "1w": 7 * 24 * HOUR };
/** How far apart the prices of a chart are. */
export type PriceStep = keyof typeof STEPS;

export const STEP_OF: Record<HistoryPeriod, PriceStep> = {
  "1W": "1h",
  "1M": "4h",
  "3M": "1d",
  "1Y": "1d",
  All: "1w",
};

/** `at`: the start of a candle, or the moment of a price that is by itself. */
export type PricePoint = {
  at: number;
  /** Of a candle, its last one. */
  priceUsd: Decimal;
  /** Null where the source tells only one price. */
  candle: { openUsd: Decimal; highUsd: Decimal; lowUsd: Decimal } | null;
};

/** From the start of the step the period begins in: a trade of its first hours has a candle too. */
export function wholeSteps(period: HistoryPeriod, now: number): TimeWindow {
  const { from, to } = upTo(period, now);
  const step = STEPS[STEP_OF[period]];
  return { from: from - (from % step), to };
}

/**
 * The window to ask for again when the prices end before now: the coin is not traded any more, and
 * its period is up to its last price. Null while it is traded. `last` may be the start of a week, so
 * the window is a week longer than the period: `lastPeriod` cuts it.
 */
export function windowOfGone(
  last: PricePoint | undefined,
  period: HistoryPeriod,
  now: number,
): TimeWindow | null {
  if (!last || now - last.at <= 2 * STEPS[STEP_OF[period]]) return null;
  const to = Math.min(now, last.at + STEPS["1w"]);
  return { from: Math.max(0, upTo(period, to).from - STEPS["1w"]), to };
}

/** The period up to the last of the prices. */
export function lastPeriod(points: PricePoint[], period: HistoryPeriod): PricePoint[] {
  const end = (points.at(-1)?.at ?? 0) + STEPS[STEP_OF[period]];
  return points.filter(({ at }) => at >= upTo(period, end).from);
}

/** From the first price to the end of the last candle. The last price of a line holds until now. */
export function windowOf(points: PricePoint[], period: HistoryPeriod, now: number): TimeWindow {
  const last = points.at(-1);
  const end = (last?.at ?? 0) + STEPS[STEP_OF[period]];
  return { from: points[0]?.at ?? 0, to: last?.candle ? end : Math.max(end, now) };
}

type Bought = Omit<Order, "side"> & { side: Exclude<Side, "reward"> };
/**
 * Each point with what was bought and sold from it to the next one. The orders are of `windowOf`, the
 * oldest first as the points: one pass over both, for the CPU.
 */
export function withTrades(points: PricePoint[], orders: Order[]) {
  const marked = points.map((point) => ({ ...point, trades: [] as Bought[] }));
  let place = 0;
  for (const { side, ...order } of orders) {
    // A reward is not bought: it has no price.
    if (side === "reward") continue;
    while ((marked[place + 1]?.at ?? Infinity) <= order.at) place++;
    marked[place]?.trades.push({ ...order, side });
  }
  return marked;
}
