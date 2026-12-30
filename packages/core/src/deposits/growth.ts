import {
  type DepositKey,
  type HeldDeposit,
  isSameDeposit,
  isShare,
  stableDeposits,
} from "./deposit.ts";
import { type Decimal, decimal, sum, ZERO } from "../common/decimal.ts";
import type { Snapshot } from "../portfolio/snapshot.ts";
import type { TimeWindow } from "../trades/tradeHistory.ts";
import type { Transfer } from "./transfer.ts";
import type { Yield } from "./yield.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** A snapshot, or only the deposits of it. */
export type DepositsAt = Pick<Snapshot, "takenAt" | "positions">;
/** What a deposit is compared by: the first and the last snapshot of a period. */
export type Ends = { first: DepositsAt; last: DepositsAt };

/** Snapshots are hourly: from an hour before, so that a week of them is not a minute too short. */
export const growthRange = ({ from, to }: TimeWindow): TimeWindow => ({ from: from - HOUR, to });

/** A sync or two that did not run make a week no shorter. */
const MISSED = 3 * HOUR;

/**
 * How much a deposit has grown by itself: what there is at the end, less what there was at the
 * start and what was put in since. `first`: the first snapshot of the period that has the deposit.
 * Null when it has no price.
 *
 * Counted in the coin: over a week a stablecoin moves as much as it earns. A share grows only in
 * price, so it is counted in dollars: by the rate of its contract, for on the market it moves more
 * in a day than it earns. Without a rate at one end both are by the market: the difference between
 * the two would look like income.
 */
export function growthYield(
  deposit: DepositKey,
  { first, last }: Ends,
  transfers: Transfer[],
): Yield | null {
  const held = (at: DepositsAt) => stableDeposits(at).find((one) => isSameDeposit(one, deposit));
  const [before, after] = [held(first), held(last)];
  if (!before) return null;

  const inDollars = isShare(deposit.asset);
  // Taken out whole, it has no price at the end any more.
  const priceUsd = inDollars ? ONE : ((after ?? before).priceUsd ?? null);
  const isRated = before.ratedUsd !== null && after?.ratedUsd !== null;
  const worth = (one: HeldDeposit) =>
    inDollars ? (isRated ? one.ratedUsd : one.valueUsd) : one.qty;
  const start = worth(before);
  const end = after ? worth(after) : ZERO;
  if (!priceUsd || !start || !end) return null;

  const length = last.takenAt - first.takenAt;
  const moved = transfers
    .filter((one) => isSameDeposit(one, deposit))
    .filter(({ at }) => at > first.takenAt && at <= last.takenAt)
    .map(({ direction, qty, at }) => ({ qty: direction === "in" ? qty : qty.negated(), at }));
  const income = end.minus(start).minus(sum(moved.map(({ qty }) => qty)));
  // A withdrawal that closed it took what was earned too: later there is no capital, not a debt.
  // When less was taken than put in, the one that closed it is not written down.
  const closing =
    after || income.isNegative() ? undefined : moved.toSorted((a, b) => a.at - b.at).at(-1);
  const until = closing?.qty.isNegative() ? closing.at : last.takenAt;
  const earning = until - first.takenAt;
  const capitalDays = sum([
    inDays(start, earning),
    ...moved.map(({ qty, at }) => inDays(qty, until - at)),
    // What was earned on the way earned too: from nothing at the start to all of it at the end.
    inDays(income.div(2), earning),
  ]);
  return {
    days: Math.floor((length + MISSED) / DAY),
    incomeUsd: income.times(priceUsd),
    capitalDaysUsd: capitalDays.times(priceUsd),
  };
}

const ONE = decimal("1");
const inDays = (qty: Decimal, time: number): Decimal => qty.times(time).div(DAY);
