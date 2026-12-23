import { z } from "zod";
import { Amount, Coin } from "./input.ts";

// Money and quantities are text with every digit; times are Unix milliseconds.

/** `reward`: a coin that came for nothing (Earn, an airdrop), at the price of zero. */
const Side = z.enum(["buy", "sell", "reward"]);

/** Unix milliseconds, as digits in an address. */
const Time = z.string().regex(/^\d+$/).transform(Number);

/** What `GET /api/trades/fees` takes in its address. */
export const TradesFilter = z.object({
  asset: z.string().min(1).optional(),
  side: Side.optional(),
  /** The orders whose last execution is at `from` or later and before `to`: the dashboard sends the midnights of its days. */
  from: Time.optional(),
  to: Time.optional(),
});

/** What `GET /api/trades` takes in its address. */
export const TradesQuery = TradesFilter.extend({
  /** `next` of the page before: the trades older than its last one. */
  before: z
    .string()
    .regex(/^\d+-\d+$/)
    .optional(),
});
export type TradesQuery = z.infer<typeof TradesQuery>;

/** `GET /api/trades`: a page of 100 orders, newest first. A manual trade is one of its own. */
export const Trades = z.object({
  trades: z.array(
    z.object({
      id: z.number(),
      /** The ID of an exchange, or `manual`: only such a one can be deleted. */
      source: z.string(),
      /** Of the last execution. */
      at: z.number(),
      asset: z.string(),
      side: Side,
      qty: z.string(),
      /** The average over the executions. */
      priceUsd: z.string(),
      quoteAsset: z.string(),
      /** Before the fee. */
      valueUsd: z.string(),
      /** Null, as its coin, when the executions paid in different coins: take `feeUsd`. */
      feeQty: z.string().nullable(),
      feeAsset: z.string().nullable(),
      feeUsd: z.string(),
      executions: z.number(),
    }),
  ),
  /** For `before`, to get the older ones; null on the last page. */
  next: z.string().nullable(),
});
export type Trades = z.infer<typeof Trades>;

const At = z.number("Enter a date and time").int();

/** `POST /api/trades`: one no exchange brought, or a reward. 204, or 422 with `Refused`. */
export const NewTrade = z.discriminatedUnion("side", [
  z.object({
    asset: Coin,
    side: z.enum(["buy", "sell"]),
    /** Before the fee. */
    qty: Amount,
    priceUsd: Amount,
    fee: Amount,
    /** `coin`: the fee was taken out of the coin itself, `fee` is its quantity. */
    feeIn: z.enum(["usd", "coin"]),
    at: At,
  }),
  /** It has no price and no fee: its cost is zero. */
  z.object({ asset: Coin, side: z.literal("reward"), qty: Amount, at: At }),
]);
export type NewTrade = z.infer<typeof NewTrade>;

/** `GET /api/trades/fees`: what all the orders `TradesFilter` leaves paid in fees. */
export const TradeFees = z.object({
  /** Summed by D1 in floating point: exact to the cent, not to every digit. */
  feesUsd: z.string(),
});
export type TradeFees = z.infer<typeof TradeFees>;

// `DELETE /api/trades/<id>`: a manual one. 204, 404, or 422 for a trade of an exchange.

/** `GET /api/trades/assets`: the coins there are trades of, from A. */
export const TradedAssets = z.object({ assets: z.array(z.string()) });
export type TradedAssets = z.infer<typeof TradedAssets>;

/** `GET /api/costs`: what each coin cost by its trades. */
export const Costs = z.object({
  /** False while the trade history loads: the numbers are then of a part of the trades. */
  historyComplete: z.boolean(),
  assets: z.array(
    z.object({
      asset: z.string(),
      /** By the trades, not the balance. */
      qty: z.string(),
      averagePriceUsd: z.string().nullable(),
      realizedPnlUsd: z.string(),
    }),
  ),
});
export type Costs = z.infer<typeof Costs>;
