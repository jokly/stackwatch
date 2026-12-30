import type { PriceStep } from "@stackwatch/core/charts/prices";
import { z } from "zod";
import type { CandleSource } from "../../use-cases/priceHistory.ts";
import type { Market, MarketSource } from "../../use-cases/prices.ts";
import { number, time } from "./fields.ts";
import { ask, UnknownParameter } from "./http.ts";

const Tickers = z.object({
  list: z.array(z.object({ symbol: z.string(), lastPrice: z.string() })),
});

/** The start, then the open, high, low and close; the newest first. */
const Candles = z.object({
  list: z.array(z.tuple([time, number, number, number, number]).rest(z.unknown())),
});
const INTERVALS: Record<PriceStep, string> = { "1h": "60", "4h": "240", "1d": "D", "1w": "W" };

/** The prices of Bybit's spot, open to everyone: they come also without a key. `base`: its site. */
export const bybitMarket = (base: string): MarketSource & CandleSource => ({
  market: async (): Promise<Market> => {
    const { list } = await ask(base, "/v5/market/tickers", "category=spot", Tickers);
    const last = new Map(list.map(({ symbol, lastPrice }) => [symbol, lastPrice]));
    // Read when asked for: of hundreds of coins a few are needed, and one that has not traded yet
    // must not stop them.
    const priceUsd = (asset: string) => number.safeParse(last.get(`${asset}USDT`)).data ?? null;
    return {
      priceUsd,
      coins: () =>
        list.flatMap(({ symbol, lastPrice }) =>
          symbol.endsWith("USDT") && lastPrice ? symbol.slice(0, -"USDT".length) : [],
        ),
    };
  },
  // A coin that is not traded any more has its candles still, so the tickers are not asked.
  candles: async (asset, step, { from, to }) => {
    const query = `category=spot&symbol=${encodeURIComponent(asset)}USDT&interval=${INTERVALS[step]}&start=${from}&end=${to}&limit=1000`;
    try {
      const { list } = await ask(base, "/v5/market/kline", query, Candles);
      return list
        .map(([at, openUsd, highUsd, lowUsd, priceUsd]) => ({
          at,
          priceUsd,
          candle: { openUsd, highUsd, lowUsd },
        }))
        .toReversed();
    } catch (error) {
      if (error instanceof UnknownParameter) return null;
      throw error;
    }
  },
});
