import { z } from "zod";
import type { Market, MarketSource } from "../../use-cases/prices.ts";
import { number } from "./fields.ts";
import { ask } from "./http.ts";

const Tickers = z.object({
  list: z.array(z.object({ symbol: z.string(), lastPrice: z.string() })),
});

/** The prices of Bybit's spot, open to everyone: they come also without a key. `base`: its site. */
export const bybitMarket = (base: string): MarketSource => ({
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
});
