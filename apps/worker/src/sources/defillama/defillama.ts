import { decimal } from "@stackwatch/core/common/decimal";
import { SourceError } from "@stackwatch/core/sync/source";
import ky, { HTTPError } from "ky";
import { z } from "zod";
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

/** DefiLlama's free API: no key, a limit it does not name. */
export const defillama = (): TokenMarket => ({
  prices: async (keys) => {
    const answer = await ky
      // Letters and digits only (`tokenOf`): they go as they are, as the answer has them.
      .get(`${API}/prices/current/${keys.join(",")}`, {
        timeout: 10_000,
        retry: 0,
      })
      .json()
      .catch((error: unknown) => {
        const how =
          error instanceof HTTPError ? `answered HTTP ${error.response.status}` : "did not answer";
        throw new SourceError(
          `DefiLlama ${how}: coins off Bybit's spot keep the prices of the snapshot before`,
        );
      });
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
});
