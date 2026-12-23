import { isStable } from "../assets/asset.ts";
import { type Decimal, sum, ZERO } from "../common/decimal.ts";
import {
  assetCosts,
  type AssetCost,
  averageSellPrice,
  isLeft,
  type PeriodCost,
} from "../trades/cost.ts";
import { countedHoldings, type Holding, holdings } from "./holding.ts";
import type { Position } from "./position.ts";
import type { Snapshot } from "./snapshot.ts";
import type { Trade } from "../trades/trade.ts";

/** What a coin has brought: held, as of the snapshot, and sold. */
export type CoinPnl = Pick<
  Holding,
  "asset" | "priceUsd" | "stale" | "averagePriceUsd" | "unrealizedPnl" | "tradesQty"
> &
  Pick<PeriodCost, "realizedInPeriodUsd" | "realizedPnlUsd"> & {
    /** Null before the first snapshot. */
    qty: Decimal | null;
  };

/** Of each coin there are trades of, also one that is sold out. `tradesUpTo`: as in `holdings`. */
export function coinPnl(
  snapshot: Snapshot | null,
  costs: PeriodCost[],
  tradesUpTo: number | null,
): CoinPnl[] {
  const held = new Map(
    (snapshot ? holdings(snapshot, costs, tradesUpTo) : []).map((holding) => [
      holding.asset,
      holding,
    ]),
  );
  return costs
    .filter(({ asset }) => !isStable(asset))
    .map(({ asset, averagePriceUsd, realizedInPeriodUsd, realizedPnlUsd }) => {
      const holding = held.get(asset);
      return {
        asset,
        qty: snapshot && (holding?.qty ?? ZERO),
        priceUsd: holding?.priceUsd ?? null,
        stale: holding?.stale ?? false,
        averagePriceUsd,
        unrealizedPnl: holding?.unrealizedPnl ?? null,
        tradesQty: holding?.tradesQty ?? null,
        realizedInPeriodUsd,
        realizedPnlUsd,
      };
    });
}

/** One coin, as "Assets" and `coinPnl` tell of it, and where it lies. */
export type CoinDetail = {
  /** Null when the latest snapshot has none of it, nor misses what the trades left. */
  holding: Holding | null;
  /** Of the latest snapshot, as the accounts have them. */
  positions: Position[];
  /** Null, as the sell price and the realized PnL, for a stablecoin and a coin without trades. */
  averagePriceUsd: Decimal | null;
  averageSellPriceUsd: Decimal | null;
  realizedPnlUsd: Decimal | null;
};

/** `trades`: of this coin only, oldest first. `tradesUpTo`: as in `holdings`. */
export function coinDetail(
  asset: string,
  snapshot: Snapshot | null,
  trades: Trade[],
  tradesUpTo: number | null,
): CoinDetail {
  const positions = snapshot?.positions.filter((position) => position.asset === asset) ?? [];
  const costs = assetCosts(trades);
  // The share is of the whole snapshot: only the positions are of the coin.
  const [holding = null] = snapshot ? holdings({ ...snapshot, positions }, costs, tradesUpTo) : [];
  const cost = isStable(asset) ? undefined : costs[0];
  return {
    holding,
    positions,
    averagePriceUsd: cost?.averagePriceUsd ?? null,
    averageSellPriceUsd: cost ? averageSellPrice(trades) : null,
    realizedPnlUsd: cost?.realizedPnlUsd ?? null,
  };
}

/** What all the coins have brought together, since the first trade. */
export type TotalPnl = {
  /** `realizedUsd` and `unrealizedUsd`; null with the latter. */
  totalUsd: Decimal | null;
  realizedUsd: Decimal;
  /** Null when coins are held and none of them has a price. Zero when nothing is held. */
  unrealizedUsd: Decimal | null;
  /** What the coins of `unrealizedUsd` cost: the average price × the quantity it is of; null with it. */
  investedUsd: Decimal | null;
  /** Bought for more than crumbs, not sold and held, but nobody tells the price: not in `unrealizedUsd`. */
  unpriced: string[];
  /** There is more or less of them than the trades add up to (`tradesQty`): their PnL is inexact. */
  differing: string[];
  /** What the sums are of, coin by coin: those bought. Null: the coin has no unrealized PnL. */
  coins: { asset: string; realizedUsd: Decimal; unrealizedUsd: Decimal | null }[];
};

/**
 * The sum of what `holdings` and the costs say of each coin. Null when the trades bought no coin:
 * there is nothing to count, which is not a PnL of zero. `tradesUpTo`: as in `holdings`.
 */
export function totalPnl(
  snapshot: Snapshot,
  costs: AssetCost[],
  tradesUpTo: number | null,
): TotalPnl | null {
  const bought = costs.filter((cost) => !isStable(cost.asset) && cost.averagePriceUsd !== null);
  if (bought.length === 0) return null;
  const traded = new Set(costs.map(({ asset }) => asset).filter((asset) => !isStable(asset)));
  const positions = snapshot.positions.filter(({ asset }) => traded.has(asset));
  const held = countedHoldings({ ...snapshot, positions }, costs, tradesUpTo);
  const realizedUsd = sum(bought.map((cost) => cost.realizedPnlUsd));
  const unrealized = held.flatMap(({ unrealizedUsd: usd }) => usd ?? []);
  const unrealizedOf = new Map(held.map(({ asset, unrealizedUsd }) => [asset, unrealizedUsd]));
  const spent = held.flatMap(({ spentUsd }) => spentUsd ?? []);
  // One written off by a sale may still lie there without a price: its PnL is all in the sale.
  const left = new Set(bought.filter(isLeft).map(({ asset }) => asset));
  const counted = held.filter(({ asset, valueUsd }) => valueUsd !== null || left.has(asset));
  const unpriced = counted
    .filter(({ countableQty, valueUsd }) => countableQty.gt(ZERO) && valueUsd === null)
    .map(({ asset }) => asset);
  const unrealizedUsd = unrealized.length === 0 && unpriced.length > 0 ? null : sum(unrealized);
  return {
    totalUsd: unrealizedUsd && realizedUsd.plus(unrealizedUsd),
    realizedUsd,
    unrealizedUsd,
    investedUsd: unrealizedUsd && sum(spent),
    unpriced,
    differing: counted.filter(({ tradesQty }) => tradesQty !== null).map(({ asset }) => asset),
    coins: bought.map(({ asset, realizedPnlUsd }) => ({
      asset,
      realizedUsd: realizedPnlUsd,
      unrealizedUsd: unrealizedOf.get(asset) ?? null,
    })),
  };
}
