import { isStable } from "../assets/asset.ts";
import { type AssetCost, CRUMBS_USD, isLeft } from "../trades/cost.ts";
import { type Decimal, decimal, sum, ZERO } from "../common/decimal.ts";
import type { Position } from "./position.ts";
import { shareOf, type Snapshot } from "./snapshot.ts";
import { isWallet } from "../wallets/wallet.ts";

/** One asset over all the accounts, with what the trades say about it. */
export type Holding = {
  asset: string;
  /** Below zero when more is owed than held. */
  qty: Decimal;
  /** Null, as the value, for a coin nobody tells the price of. */
  priceUsd: Decimal | null;
  valueUsd: Decimal | null;
  /** Of the portfolio's total. Below zero for a debt. */
  share: Decimal | null;
  /** A part of it is carried over from an earlier snapshot. */
  stale: boolean;
  /**
   * Null, as the PnL, for a stablecoin and for a coin without trades. What a wallet has on top of
   * the trades is in no PnL.
   */
  averagePriceUsd: Decimal | null;
  /** `ratio` is null when all of it came for nothing (rewards): there is nothing to divide by. */
  unrealizedPnl: { usd: Decimal; ratio: Decimal | null } | null;
  /** What the quantity of the PnL cost: the average price × it. Null with the PnL. */
  investedUsd: Decimal | null;
  /** How much of `qty` is compared with the trades; the PnL is of it, of rewards alone only up to them. */
  countableQty: Decimal;
  /**
   * How much there should be by the trades. Null when that is what there is, or more in a wallet, and
   * when it cannot be compared.
   */
  tradesQty: Decimal | null;
};

/** A withdrawal, Convert and a reward not written down are not trades: after them the quantities part. */
const TOLERANCE = decimal("0.005");

/**
 * The assets of a snapshot, and the coins that are only in the trades: one withdrawn whole must
 * not disappear without a word. `tradesUpTo`: the trades behind `costs` are all there until then.
 */
export const holdings = (
  snapshot: Snapshot,
  costs: AssetCost[],
  tradesUpTo: number | null,
): Holding[] =>
  countedHoldings(snapshot, costs, tradesUpTo).map(({ unrealizedUsd, spentUsd, ...held }) => ({
    ...held,
    share: held.valueUsd && shareOf(held.valueUsd, snapshot),
    investedUsd: spentUsd,
    unrealizedPnl: unrealizedUsd &&
      spentUsd && {
        usd: unrealizedUsd,
        ratio: spentUsd.isZero() ? null : unrealizedUsd.div(spentUsd),
      },
  }));

/** `spentUsd`: what the quantity the PnL is of was bought for. */
type Counted = Omit<Holding, "share" | "unrealizedPnl" | "investedUsd"> &
  Record<"unrealizedUsd" | "spentUsd", Decimal | null>;

/** `holdings` without the ratios: a division takes the most CPU, and the PnL of years needs none. */
export function countedHoldings(
  snapshot: Pick<Snapshot, "takenAt" | "positions" | "exchangesRead">,
  costs: AssetCost[],
  tradesUpTo: number | null,
): Counted[] {
  // Balances and trades of different times, or a part of the trades, tell nothing. A wallet that does
  // not answer stops only the coins it had: the others are where they were.
  const comparable =
    snapshot.exchangesRead && tradesUpTo !== null && tradesUpTo >= snapshot.takenAt;
  const coins = new Map(costs.filter(({ asset }) => !isStable(asset)).map((c) => [c.asset, c]));
  const held = Map.groupBy(snapshot.positions, ({ asset }) => asset);

  const gone = [...coins.values()].filter(
    (cost) => comparable && !held.has(cost.asset) && differs(ZERO, cost, null),
  );
  return [...held, ...gone.map(({ asset }): [string, Position[]] => [asset, []])].map(
    ([asset, positions]) => {
      const cost = coins.get(asset);
      const qty = sum(positions.map((position) => position.qty));
      const valueUsd = valueOf(positions);
      const priceUsd = valueUsd && (priceOf(positions) ?? positions[0]?.priceUsd ?? null);
      const countable = cost ? countableQty(positions, cost) : qty;
      // Of rewards alone what came on top of them has no cost to count at: zero would make it profit.
      const ofPnl =
        cost?.averagePriceUsd?.isZero() && countable.gt(cost.qty) ? cost.qty : countable;
      const stale = positions.some((position) => position.stale);
      return {
        asset,
        qty,
        priceUsd,
        valueUsd,
        stale,
        averagePriceUsd: cost?.averagePriceUsd ?? null,
        // Of one written off by a sale the loss is in the sale: once.
        ...unrealized(
          ofPnl,
          ofPnl.eq(qty) ? valueUsd : priceUsd && priceUsd.times(ofPnl),
          cost && !isWrittenOff(cost, countable) ? cost.averagePriceUsd : null,
        ),
        countableQty: countable,
        tradesQty:
          comparable && !stale && cost && differs(countable, cost, priceUsd) ? cost.qty : null,
      };
    },
  );
}

/** Sold down to crumbs, and yet held: what is left came without a known cost. */
const isWrittenOff = (cost: AssetCost, held: Decimal): boolean =>
  !isLeft(cost) && cost.qty.lt(held);

/**
 * How much of a coin is compared with the trades and has a PnL: all of it, but what a wallet has on
 * top of the trades. A coin on a chain comes without one (a swap, a transfer, some ETH for the
 * fees), so nobody knows what it cost, and that it is there is no mistake. What the trades tell of
 * may have moved into a wallet: it is counted there.
 */
function countableQty(positions: Position[], { qty: traded }: AssetCost): Decimal {
  const held = sum(positions.map(({ qty }) => qty));
  const inWallets = sum(
    positions.filter(({ accountId }) => isWallet(accountId)).map(({ qty }) => qty),
  );
  if (!inWallets.gt(ZERO)) return held;
  const elsewhere = held.minus(inWallets);
  const known = elsewhere.gt(traded) ? elsewhere : traded;
  return known.lt(held) ? known : held;
}

/**
 * Of all that is held and owed, not of the difference: sources tell slightly other prices, and 1
 * less 0.99 would make a dollar of it ten. Null when there is nothing.
 */
function priceOf(positions: Position[]): Decimal | null {
  const qty = sum(positions.map((position) => position.qty.abs()));
  const valueUsd = sum(positions.flatMap((position) => position.valueUsd?.abs() ?? []));
  return qty.isZero() ? null : valueUsd.div(qty);
}

/** Null when a part has no price: the rest alone would pass for the whole. */
function valueOf(positions: Position[]): Decimal | null {
  const values = positions.flatMap(({ valueUsd }) => valueUsd ?? []);
  return values.length === positions.length ? sum(values) : null;
}

/** (price − average) × quantity; of rewards alone, all they are worth. A debt was not bought: it has none. */
function unrealized(
  qty: Decimal,
  valueUsd: Decimal | null,
  average: Decimal | null,
): Pick<Counted, "unrealizedUsd" | "spentUsd"> {
  if (!valueUsd || !average || !qty.gt(ZERO)) return { unrealizedUsd: null, spentUsd: null };
  const spentUsd = average.times(qty);
  return { unrealizedUsd: valueUsd.minus(spentUsd), spentUsd };
}

/**
 * The difference is worth today's price or what it cost, the more of the two: a coin worth nothing
 * now still has a difference worth telling. Without both any is.
 */
function differs(held: Decimal, traded: AssetCost, priceUsd: Decimal | null): boolean {
  const difference = held.minus(traded.qty).abs();
  // What came for nothing tells no price: the last trade does, if there was one.
  const average = traded.averagePriceUsd?.isZero() ? traded.lastPriceUsd : traded.averagePriceUsd;
  const price = priceUsd && average?.gt(priceUsd) ? average : (priceUsd ?? average);
  return (
    difference.gt(traded.qty.times(TOLERANCE)) &&
    (price === null || difference.times(price).gte(CRUMBS_USD))
  );
}
