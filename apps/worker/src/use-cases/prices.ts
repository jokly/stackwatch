import { isListOld } from "@stackwatch/core/assets/coin";
import type { Prices } from "@stackwatch/core/portfolio/position";
import {
  keyOf,
  marketPrice,
  type OtherPrice,
  type OtherPrices,
  type PriceLink,
  type TokenPrice,
  tokenOf,
} from "@stackwatch/core/assets/price";
import { ZERO } from "@stackwatch/core/common/decimal";
import { SourceError, SourceRefused } from "@stackwatch/core/sync/source";
import { attempt, attemptOf } from "./attempt.ts";
import type { Exchange } from "./exchange.ts";

/** `sources/bybit/market.ts`: the prices everything is counted by. Throws a `SourceError`. */
export type MarketSource = { market(): Promise<Market> };
/** Every coin of the exchange at once: one request, however many are needed. */
export type Market = {
  priceUsd: Prices;
  /** The ones traded for USDT. */
  coins(): string[];
};
/** `db/prices.ts` */
export type PriceLinks = {
  list(): Promise<PriceLink[]>;
  save(link: PriceLink): Promise<void>;
};
/**
 * `sources/defillama/defillama.ts`: by `keyOf`, one request for all. Null for an entry that cannot be read.
 * Throws a `SourceError`.
 */
export type TokenMarket = { prices(keys: string[]): Promise<Map<string, TokenPrice | null>> };

/** The exchanges are asked of so many coins a sync, one request each: 50 requests are all a call has. */
const LINKS_A_SYNC = 3;

/** For the coins of the exchanges off the market's spot. */
export const priceUseCases = (links: PriceLinks, market: TokenMarket) => ({
  /**
   * The prices of the coins the market has none for. `coins`: each with an exchange that has it, which
   * is asked of its contract. A coin without one has no price. What does not come is carried over from
   * `before`, stale, or stays without a price, stale too: the snapshot is not whole.
   * `error`: what did not come, for the status.
   */
  prices: async (
    coins: Map<string, Pick<Exchange, "id" | "contracts">>,
    now: number,
    before: Prices,
  ): Promise<{ prices: OtherPrices; error: SourceError | null }> => {
    const assets = [...coins.keys()];
    if (assets.length === 0) return { prices: () => null, error: null };
    const known = new Map((await links.list()).map((one) => [one.asset, one]));
    const due = [...coins].filter(([asset, exchange]) => {
      const one = known.get(asset);
      const isDue = !one || (one.token === null && isListOld(one.checkedAt, now));
      return isDue && exchange.contracts;
    });
    let error: SourceError | null = null;
    let asked = 0;
    const failed = new Set<string>();
    for (const [asset, exchange] of due) {
      if (asked >= LINKS_A_SYNC) break;
      // What refused one coin would refuse the next; another exchange may answer.
      if (failed.has(exchange.id)) continue;
      asked += 1;
      const contracts = await attemptOf(
        exchange.id,
        async () => (await exchange.contracts?.(asset)) ?? [],
      );
      error ??= contracts.error;
      if (contracts.error) failed.add(exchange.id);
      // What did not answer may answer the next sync; a refusal is asked about a day later.
      if (contracts.data || contracts.error instanceof SourceRefused) {
        const one = { asset, token: contracts.data && tokenOf(contracts.data), checkedAt: now };
        await links.save(one);
        known.set(asset, one);
      }
    }

    const tokens = assets.flatMap((asset) => known.get(asset)?.token ?? []);
    if (tokens.length === 0) return { prices: () => null, error };
    const keys = [...new Set(tokens.map(keyOf))];
    const told = await attempt(() => market.prices(keys));
    // Not one of them, when one had a price: the answer went wrong, they are not all gone at once.
    const linked = assets.filter((asset) => known.get(asset)?.token);
    const lost =
      told.data?.size === 0 && linked.some((asset) => before(asset)?.gt(ZERO))
        ? new SourceError(
            "DefiLlama told no price of the coins off Bybit's spot: they keep the prices of the snapshot before",
          )
        : null;
    const answer = lost ? null : told.data;
    const unread = keys.filter((key) => answer?.get(key) === null);
    const prices = (asset: string): OtherPrice | null => {
      const token = known.get(asset)?.token;
      if (!token) return null;
      const price = answer?.get(keyOf(token));
      return price === null || !answer
        ? { priceUsd: before(asset), stale: true }
        : { priceUsd: marketPrice(price, now), stale: false };
    };
    const misread =
      unread.length > 0
        ? new SourceError(
            `DefiLlama's answer has another shape for ${unread.join(", ")}: its coin keeps the price of the snapshot before`,
          )
        : null;
    return { prices, error: told.error ?? lost ?? misread ?? error };
  },
});
export type PriceUseCases = ReturnType<typeof priceUseCases>;
