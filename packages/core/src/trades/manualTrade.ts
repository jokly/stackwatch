import { isStable } from "../assets/asset.ts";
import { type Listing, unpriced } from "../assets/coin.ts";
import { type Decimal, ZERO } from "../common/decimal.ts";
import { Refusal, refuseFaults } from "../common/refusal.ts";
import { MANUAL, QUOTES, reward, type Trade } from "./trade.ts";

/** Trades are of a coin as a whole, not of a place: one account has all the manual ones. */
export const MANUAL_TRADES_ACCOUNT = "manual";

/** What a fee is taken in: many exchanges take it out of the coin that was bought. */
export const FEE_IN = ["usd", "coin"] as const;

/** A trade made elsewhere, as a person writes it down. */
export type TradeEntry = Pick<Trade, "asset" | "qty" | "priceUsd" | "at"> & {
  side: "buy" | "sell";
  fee: Decimal;
  feeIn: (typeof FEE_IN)[number];
};
/** A coin that came for nothing: staking, Launchpool, an airdrop. It has no price, nor a fee. */
export type RewardEntry = Pick<Trade, "asset" | "qty" | "at"> & { side: "reward" };

/** Before the first bitcoin: a year typed wrong. */
const FIRST_COIN = Date.UTC(2009, 0, 3);

/** Throws a `Refusal` with the names of the entry's values. */
export function manualTrade(entry: TradeEntry, listing: Listing, now: number): Trade {
  const { asset, side, qty, priceUsd, fee, feeIn, at } = entry;
  refuseFaults({
    asset: QUOTES.some((quote) => quote === asset)
      ? `${asset} is what coins are paid for with, it has no average price`
      : unpriced(asset, listing),
    qty: qty.gt(ZERO) ? null : "Enter a quantity above zero",
    priceUsd: priceUsd.gt(ZERO) ? null : "Enter a price above zero",
    fee: wrongFee(entry),
    at: wrongTime(at, now),
  });
  return {
    asset,
    side,
    qty,
    priceUsd,
    quoteAsset: "USDT",
    feeQty: fee,
    feeAsset: feeIn === "coin" ? asset : "USDT",
    feeUsd: feeIn === "coin" ? fee.times(priceUsd) : fee,
    at,
  };
}

/**
 * Throws a `Refusal`. `listing`: of Bybit's spot, or `listed` when the portfolio holds the coin, so
 * the name is not a typo. The price is not needed: it is zero.
 */
export function manualReward(entry: RewardEntry, listing: Listing, now: number): Trade {
  const { asset, qty, at } = entry;
  refuseFaults({
    asset: wrongReward(asset, listing),
    qty: qty.gt(ZERO) ? null : "Enter a quantity above zero",
    at: wrongTime(at, now),
  });
  return reward(entry);
}

function wrongReward(asset: string, listing: Listing): string | null {
  if (isStable(asset)) return `${asset} is a dollar, it has no average price`;
  if (listing === "unlisted")
    return `There is no ${asset} on Bybit's spot or in the portfolio: check the name`;
  return unpriced(asset, listing);
}

/** Of what a person writes down; null when there is nothing wrong. */
export function wrongTime(at: number, now: number): string | null {
  if (at > now) return "This time has not come yet";
  return at < FIRST_COIN ? "There were no coins then: check the year" : null;
}

function wrongFee({ fee, feeIn, qty, asset }: TradeEntry): string | null {
  if (fee.isNegative()) return "A fee cannot be below zero";
  // Nothing would be left of a purchase to have an average price.
  return feeIn === "coin" && fee.gte(qty) && qty.gt(ZERO)
    ? `The fee is as large as the trade: is it in USD, not in ${asset}?`
    : null;
}

/** A trade of an exchange is a fact: without it the average price would be wrong, and it does not come twice. */
export function checkRemovable(source: string): void {
  if (source !== MANUAL)
    throw new Refusal("This trade came from an exchange: it cannot be deleted");
}
