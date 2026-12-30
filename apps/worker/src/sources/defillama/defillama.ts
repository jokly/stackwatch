import { decimal } from "@stackwatch/core/common/decimal";
import { SourceError } from "@stackwatch/core/sync/source";
import { STEPS } from "@stackwatch/core/charts/prices";
import ky, { HTTPError } from "ky";
import { z } from "zod";
import type { LineSource } from "../../use-cases/priceHistory.ts";
import type { TokenMarket } from "../../use-cases/prices.ts";

const API = "https://coins.llama.fi";

/** Prices come as JSON numbers, as long as a double has digits. */
const number = z.number().transform((value, ctx) => {
  try {
    return decimal(String(value));
  } catch {
    ctx.addIssue("Not a decimal number");
    return z.NEVER;
  }
});
/** A token DefiLlama does not know is not in the answer. Each is read by itself. */
const Prices = z.object({ coins: z.record(z.string(), z.unknown()) });
const Price = z.object({ price: number, timestamp: z.number().int() });

const Line = z.object({
  coins: z.record(
    z.string(),
    z.object({ prices: z.array(z.object({ price: number, timestamp: z.number().int() })) }),
  ),
});
/** It refuses to tell more prices at once. */
const MOST = 500;

/** `lost`: what a person is without when it does not answer. */
const ask = (path: string, lost = ""): Promise<unknown> =>
  ky
    .get(`${API}${path}`, { timeout: 10_000, retry: 0 })
    .json()
    .catch((error: unknown) => {
      const how =
        error instanceof HTTPError ? `answered HTTP ${error.response.status}` : "did not answer";
      throw new SourceError(`DefiLlama ${how}${lost}`);
    });

/** DefiLlama's free API: no key, a limit it does not name. */
export const defillama = (): TokenMarket & LineSource => ({
  prices: async (keys) => {
    const answer = await ask(
      // Letters and digits only (`tokenOf`): they go as they are, as the answer has them.
      `/prices/current/${keys.join(",")}`,
      ": coins off Bybit's spot keep the prices of the snapshot before",
    );
    const prices = Prices.safeParse(answer);
    if (!prices.success) throw new SourceError("DefiLlama's answer has another shape");
    const told = Object.entries(prices.data.coins);
    return new Map(
      told.map(([key, entry]) => {
        const price = Price.safeParse(entry).data;
        return [key, price ? { priceUsd: price.price, at: price.timestamp * 1000 } : null];
      }),
    );
  },
  line: async (key, step, { from, to }) => {
    // Both ends: the first price is the one the period begins with.
    const span = Math.min(MOST, Math.ceil((to - from) / STEPS[step]) + 1);
    const end = Math.floor(to / 1000);
    const answer = Line.safeParse(
      await ask(`/chart/${key}?end=${end}&span=${span}&period=${step}`),
    );
    if (!answer.success) throw new SourceError("DefiLlama's answer has another shape");
    const prices = answer.data.coins[key]?.prices ?? [];
    return (
      prices
        // Of a coin priced seldom the same price is the nearest one to several times.
        .filter(({ timestamp }, i) => timestamp > (prices[i - 1]?.timestamp ?? 0))
        .map(({ price, timestamp }) => ({ at: timestamp * 1000, priceUsd: price, candle: null }))
    );
  },
});
