import { isStable, pricedAs } from "@stackwatch/core/assets/asset";
import { type Contract, keyOf, knownContract } from "@stackwatch/core/assets/price";
import { isNamedByContract } from "@stackwatch/core/assets/token";
import { type HistoryPeriod, upTo } from "@stackwatch/core/charts/history";
import {
  lastPeriod,
  type PricePoint,
  type PriceStep,
  STEP_OF,
  windowOf,
  windowOfGone,
  withTrades,
} from "@stackwatch/core/charts/prices";
import { type Order, ordersOf } from "@stackwatch/core/trades/order";
import type { TimeWindow } from "@stackwatch/core/trades/tradeHistory";
import type { HeldAssets } from "./assets.ts";
import type { PriceLinks } from "./prices.ts";
import type { TradeStore } from "./trades.ts";

/** `sources/bybit/market.ts`. Oldest first. Throws a `SourceError`. */
export type CandleSource = {
  /** Null: it has never traded the coin. Empty: not in this window. */
  candles(asset: string, step: PriceStep, window: TimeWindow): Promise<PricePoint[] | null>;
};
/** `sources/defillama/defillama.ts`, by `keyOf`. Oldest first, empty when it knows none. Throws a `SourceError`. */
export type LineSource = {
  line(key: string, step: PriceStep, window: TimeWindow): Promise<PricePoint[]>;
};

interface Needs {
  market: CandleSource;
  tokens: LineSource;
  snapshots: HeldAssets;
  links: Pick<PriceLinks, "list">;
  trades: Pick<TradeStore, "latest">;
}

/** The one thing that is asked of the sources while a person waits, and stored nowhere. */
export const priceHistoryUseCases = ({ market, tokens, snapshots, links, trades }: Needs) => {
  /** Up to the last candle of a coin that is not traded any more. */
  async function candles(asset: string, period: HistoryPeriod, now: number) {
    const step = STEP_OF[period];
    const found = await market.candles(asset, step, upTo(period, now));
    if (found === null) return [];
    // Nothing of late does not mean there was nothing.
    const last = found.at(-1) ?? (await market.candles(asset, "1w", upTo("All", now)))?.at(-1);
    const gone = windowOfGone(last, period, now);
    // A dollar goes on elsewhere, and its contract is known: DAI has old candles there.
    if (gone && isStable(asset)) return [];
    if (!gone || period === "All") return found;
    return lastPeriod((await market.candles(asset, step, gone)) ?? [], period);
  }

  async function contractOf(asset: string): Promise<Contract | null> {
    const [snapshot, linked] = await Promise.all([snapshots.latest(), links.list()]);
    return knownContract(asset, snapshot?.positions ?? [], linked);
  }

  async function line(asset: string, period: HistoryPeriod, now: number) {
    const token = await contractOf(asset);
    return token ? tokens.line(keyOf(token), STEP_OF[period], upTo(period, now)) : [];
  }

  /** The prices are worth showing without them: the list of the trades tells of its own failure. */
  async function ordersIn(asset: string, window: TimeWindow): Promise<Order[]> {
    try {
      const all = { asset, ...window, limit: Number.MAX_SAFE_INTEGER };
      return ordersOf(await trades.latest(all)).toReversed();
    } catch (error) {
      console.error("The trades of a chart did not come:", error);
      return [];
    }
  }

  return {
    /** Empty when nobody has a price of the coin. Throws a `SourceError`. */
    of: async (asset: string, period: HistoryPeriod, now: number) => {
      const name = pricedAs(asset);
      const traded = isNamedByContract(name) ? [] : await candles(name, period, now);
      const points = traded.length > 0 ? traded : await line(name, period, now);
      if (points.length === 0) return [];
      return withTrades(points, await ordersIn(asset, windowOf(points, period)));
    },
  };
};
export type PriceHistoryUseCases = ReturnType<typeof priceHistoryUseCases>;
