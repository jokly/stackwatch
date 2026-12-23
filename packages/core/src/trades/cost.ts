import { type Decimal, decimal, sum, ZERO } from "../common/decimal.ts";
import { type Trade, tradeValue } from "./trade.ts";
import type { TimeWindow } from "./tradeHistory.ts";

/** What the trades say about one coin. `qty` is not the balance: deposits are not trades. */
export type AssetCost = {
  asset: string;
  qty: Decimal;
  /** A moving average over the buys, fees included; null while nothing was bought. */
  averagePriceUsd: Decimal | null;
  realizedPnlUsd: Decimal;
  /** Of the last buy or sell: a reward tells none. */
  lastPriceUsd: Decimal | null;
};

/** What is worth less is crumbs. */
export const CRUMBS_USD = decimal("1");

/**
 * The trades leave more than crumbs of it: what was bought is not all sold or written off. Rewards
 * alone cost nothing, so any of them is more.
 */
export const isLeft = ({ qty, averagePriceUsd }: AssetCost): boolean =>
  averagePriceUsd?.isZero() ? qty.gt(ZERO) : (averagePriceUsd?.times(qty).gte(CRUMBS_USD) ?? false);

const nothing = (asset: string): AssetCost => ({
  asset,
  qty: ZERO,
  averagePriceUsd: null,
  realizedPnlUsd: ZERO,
  lastPriceUsd: null,
});

/** The cost of each coin by its trades, oldest first. In the order the coins first appear. */
export const assetCosts = (trades: Trade[]): AssetCost[] =>
  assetCostsAt(trades, [Number.POSITIVE_INFINITY])[0] ?? [];

/** The same at several times, earliest first, by the trades up to each: one pass for all of them. */
export function assetCostsAt(trades: Trade[], times: number[]): AssetCost[][] {
  const costs = new Map<string, AssetCost>();
  let next = 0;
  return times.map((time) => {
    for (let trade = trades[next]; trade && trade.at <= time; trade = trades[++next])
      costs.set(trade.asset, traded(costs.get(trade.asset) ?? nothing(trade.asset), trade));
    return [...costs.values()];
  });
}

export type PeriodCost = AssetCost & {
  /** The part of `realizedPnlUsd` that the sells of the period made. */
  realizedInPeriodUsd: Decimal;
};

/**
 * As `assetCosts`, and what was realized from `from` until `to`. It takes the trades before and
 * after the period too: what was sold in it was bought at the average of all the buys before.
 */
export function periodCosts(trades: Trade[], { from, to }: TimeWindow): PeriodCost[] {
  const costs = new Map<string, PeriodCost>();
  for (const trade of trades) {
    const { realizedInPeriodUsd, ...before } = costs.get(trade.asset) ?? {
      ...nothing(trade.asset),
      realizedInPeriodUsd: ZERO,
    };
    const after = traded(before, trade);
    const isInPeriod = trade.at >= from && trade.at < to;
    costs.set(trade.asset, {
      ...after,
      realizedInPeriodUsd: isInPeriod
        ? realizedInPeriodUsd.plus(after.realizedPnlUsd).minus(before.realizedPnlUsd)
        : realizedInPeriodUsd,
    });
  }
  return [...costs.values()];
}

function traded(before: AssetCost, trade: Trade): AssetCost {
  if (trade.side === "reward") return bought(before, trade);
  const after = trade.side === "sell" ? sold(before, trade) : bought(before, trade);
  return { ...after, lastPriceUsd: trade.priceUsd };
}

function bought(before: AssetCost, trade: Trade): AssetCost {
  // A fee in the coin itself makes the purchase smaller; any other makes it dearer.
  const feeInCoin = trade.feeAsset === trade.asset;
  const received = feeInCoin ? trade.qty.minus(trade.feeQty) : trade.qty;
  const paid = trade.qty.times(trade.priceUsd).plus(feeInCoin ? ZERO : trade.feeUsd);

  const qty = before.qty.plus(received);
  // Dust that the fee took whole.
  if (qty.isZero()) return before;
  // A reward to what cost under a dollar (sold down to crumbs, or dust) lets that cost go: the coin
  // would stay written off, and what came for nothing out of the PnL.
  const kept =
    trade.side === "reward" && !isLeft(before)
      ? ZERO
      : before.qty.times(before.averagePriceUsd ?? ZERO);
  const spent = kept.plus(paid);
  return { ...before, qty, averagePriceUsd: spent.div(qty) };
}

/** What was sold above what the trades bought has no known cost: it stays out of the PnL. */
function sold(before: AssetCost, trade: Trade): AssetCost {
  if (before.averagePriceUsd === null || before.qty.isZero()) return before;
  const ofBought = trade.qty.lt(before.qty) ? trade.qty : before.qty;
  const gain = trade.priceUsd.minus(before.averagePriceUsd).times(ofBought);
  const fee = trade.feeUsd.times(ofBought).div(trade.qty);
  return {
    ...before,
    qty: before.qty.minus(ofBought),
    realizedPnlUsd: before.realizedPnlUsd.plus(gain).minus(fee),
  };
}

/** What the sells of a coin got for one, the fee taken off; null when none was sold. */
export function averageSellPrice(trades: Trade[]): Decimal | null {
  const sells = trades.filter(({ side }) => side === "sell");
  const qty = sum(sells.map((trade) => trade.qty));
  const got = sum(sells.map(tradeValue)).minus(sum(sells.map(({ feeUsd }) => feeUsd)));
  return qty.isZero() ? null : got.div(qty);
}
