import { z } from "zod";
import { HistoryPeriod } from "./portfolio.ts";

// Money, quantities and ratios are text with every digit. A ratio of 0.0412 is 4.12%.

/**
 * What a position of a wallet is made of, the largest first: the quantities add up to its own. Null
 * for what is not in a wallet, and in a snapshot from before it was written down.
 */
export const PositionParts = z
  .array(
    z.object({
      /** As a person reads it: `Base`. */
      chain: z.string(),
      /** Below zero for a loan. */
      qty: z.string(),
      /** What the share token of a deposit calls itself, like a vault: a stranger's text. */
      name: z.string().nullable(),
      /** The contract in the explorer of the chain; null for the chain's own coin. */
      url: z.string().nullable(),
    }),
  )
  .nullable();
export type PositionParts = z.infer<typeof PositionParts>;

/** `GET /api/assets`: what the latest snapshot holds. Empty before the first one. */
export const Assets = z.object({
  /** False while the trade history loads: the average prices and the PnL are of a part of it. */
  historyComplete: z.boolean(),
  assets: z.array(
    z.object({
      asset: z.string(),
      /** Below zero, as the value and the share, when more is owed than held. */
      qty: z.string(),
      /** Null, as the value, when no source tells it. */
      priceUsd: z.string().nullable(),
      valueUsd: z.string().nullable(),
      share: z.string().nullable(),
      /** Carried over from an earlier snapshot. */
      stale: z.boolean(),
      /** Null, as the PnL, for a stablecoin and for a coin without trades. */
      averagePriceUsd: z.string().nullable(),
      /** `ratio` is null when all of it came as rewards, at the cost of zero. */
      unrealizedPnl: z.object({ usd: z.string(), ratio: z.string().nullable() }).nullable(),
      /**
       * The quantity by the trades, when it is more than 0.5% and a dollar away from `qty`. What a
       * wallet has on top of the trades is no such difference, and is in no PnL. Null also when it cannot be compared: the coin is
       * `stale`, an exchange did not answer, or the trades are not loaded up to the snapshot.
       */
      tradesQty: z.string().nullable(),
    }),
  ),
});
export type Assets = z.infer<typeof Assets>;

/**
 * `GET /api/assets/<asset>`: one coin, as `GET /api/assets` has it, with what its trades say and
 * where it lies. A coin there is nothing of is an answer too: no `held`, no `positions`.
 */
export const AssetDetail = z.object({
  historyComplete: z.boolean(),
  /** Its row of `GET /api/assets`; null when the latest snapshot has none of it. */
  held: Assets.shape.assets.element
    .extend({
      /** What the quantity of the PnL cost: the average price × it. Null with the PnL. */
      investedUsd: z.string().nullable(),
    })
    .nullable(),
  /** By its trades. Null, as the two below, for a stablecoin and a coin without trades. */
  averagePriceUsd: z.string().nullable(),
  /** Of all the sells, the fee taken off; null also when nothing was sold. */
  averageSellPriceUsd: z.string().nullable(),
  /** Of all the sells known, as `realizedAllTimeUsd` of MCP's `get_pnl`. */
  realizedPnlUsd: z.string().nullable(),
  /** Of the latest snapshot, the oldest account first. A loan is below zero. */
  positions: z.array(
    z.object({
      account: z.object({ id: z.string(), name: z.string() }),
      /** Where it is put: `Aave`, `Flexible Savings`. Null for what lies in the account. */
      protocol: z.string().nullable(),
      type: z.enum(["wallet", "loan", "deposit", "reward"]),
      qty: z.string(),
      /** Null when no source tells the price. */
      valueUsd: z.string().nullable(),
      stale: z.boolean(),
      parts: PositionParts,
    }),
  ),
});
export type AssetDetail = z.infer<typeof AssetDetail>;

/** What `GET /api/assets/<asset>/prices` takes in its address. */
export const PricesQuery = z.object({ period: HistoryPeriod });

/**
 * `GET /api/assets/<asset>/prices?period=`: how the price moved, oldest first, up to now or to the last
 * price of a coin that is not traded any more. Asked of Bybit or DefiLlama at each request: 502 when
 * the source does not answer. Empty: nobody has a price of the coin in the period.
 */
export const AssetPrices = z.object({
  /** `2026-05-28`, of UTC: the last day of a coin that has not been traded on Bybit for a week. Else null. */
  lastDay: z.string().nullable(),
  points: z.array(
    z.object({
      /** The start of a candle, or the moment of a price: an hour apart in 1W, 4 in 1M, a week in All, else a day. */
      at: z.number(),
      /** Of a candle, its last one. */
      priceUsd: z.string(),
      /** Null for every point where the source tells only one price: a line. */
      candle: z.object({ openUsd: z.string(), highUsd: z.string(), lowUsd: z.string() }).nullable(),
      /** The orders from this point to the next one, oldest first, without rewards. */
      trades: z.array(
        z.object({
          id: z.number(),
          side: z.enum(["buy", "sell"]),
          at: z.number(),
          qty: z.string(),
          priceUsd: z.string(),
        }),
      ),
    }),
  ),
});
export type AssetPrices = z.infer<typeof AssetPrices>;
