import {
  type DepositKey,
  distinctDeposits,
  type HeldDeposit,
  isSameDeposit,
  stableDeposits,
} from "./deposit.ts";
import { type Decimal, decimal, sum, ZERO } from "../common/decimal.ts";
import { type DepositsAt, growthYield } from "./growth.ts";
import {
  feedOf,
  hasNoPaidDay,
  type IncomePeriod,
  type InterestFeed,
  type Payout,
  payoutYield,
} from "./payout.ts";
import { type Snapshot, tellsOf } from "../portfolio/snapshot.ts";
import type { Transfer } from "./transfer.ts";
import { isWallet } from "../wallets/wallet.ts";
import type { Yield } from "./yield.ts";

/** What the income of the deposits in dollars over a period is counted from. */
export type IncomeData = {
  period: IncomePeriod;
  /** The first and the last snapshot of it; null when there is none. */
  ends: { first: DepositsAt; last: DepositsAt & Pick<Snapshot, "accounts"> } | null;
  /** The deposits to tell of, whatever they brought. Interest is counted at their price. */
  held: HeldDeposit[];
  /** Within the `payoutRange`. */
  payouts: Payout[];
  /** Every one there is, also of an exchange that is not connected any more. */
  feeds: InterestFeed[];
  transfers: Transfer[];
};

const ONE = decimal("1");
/** There was no such deposit in the period. */
const NOT_YET: Yield = { days: 0, incomeUsd: ZERO, capitalDaysUsd: null };

const isIn = (deposits: DepositKey[], key: DepositKey) =>
  deposits.some((one) => isSameDeposit(one, key));

/**
 * Every deposit there is or was in the period. `late`: those that are not in its first snapshot and
 * grow by themselves, so `depositYield` needs the first snapshot that has them.
 */
export function incomeDeposits({ period, ends, held, payouts, feeds, transfers }: IncomeData): {
  deposits: DepositKey[];
  late: DepositKey[];
} {
  // Disconnected, or not read yet after it came back: what it had was not lost. Of an exchange only a
  // snapshot with its accounts written down can tell.
  const notRead = (accountId: string) =>
    ends !== null &&
    (isWallet(accountId) || (ends.last.accounts && feeds.some((one) => one.accountId === accountId))
      ? !tellsOf(ends.last, accountId)
      : false);
  const atStart = ends ? stableDeposits(ends.first) : [];
  const deposits = distinctDeposits([
    ...held,
    ...atStart,
    ...(ends ? stableDeposits(ends.last) : []),
    ...payouts,
    // One that began and ended within the period.
    ...transfers.filter(({ at }) => at >= period.from && at < period.to),
  ]).filter(({ accountId }) => !notRead(accountId));
  return { deposits, late: deposits.filter((one) => !feedOf(feeds, one) && !isIn(atStart, one)) };
}

/**
 * What a deposit brought over the period. Null when it cannot be told: the history of interest is
 * loading, or there is no price. `beginnings`: of the `late` ones, those that were found.
 */
export function depositYield(
  deposit: DepositKey,
  { period, ends, held, payouts, feeds, transfers }: IncomeData,
  beginnings: (DepositsAt | null)[],
): Yield | null {
  const feed = feedOf(feeds, deposit);
  if (feed === null) {
    const first = [ends?.first, ...beginnings].find(
      (at) => at && isIn(stableDeposits(at), deposit),
    );
    return first && ends ? growthYield(deposit, { first, last: ends.last }, transfers) : NOT_YET;
  }
  const ofThis = payouts.filter((one) => isSameDeposit(one, deposit));
  const priceUsd = held.find((one) => isSameDeposit(one, deposit))?.priceUsd ?? ONE;
  return payoutYield(feed, ofThis, period, priceUsd);
}

/**
 * Whether a deposit in an exchange looks as if it brought nothing only because its interest is paid once
 * a day, and that of the period is still to come. A day missing from a longer one is not told of.
 */
export const isInterestLate = (
  yields: { deposit: DepositKey; brought: Yield | null }[],
  { period, ends, held, feeds }: Pick<IncomeData, "period" | "ends" | "held" | "feeds">,
): boolean =>
  yields.some(({ deposit, brought }) => {
    const feed = feedOf(feeds, deposit);
    return (
      feed !== null &&
      // Null is of the `untold`.
      brought !== null &&
      hasNoPaidDay(feed, period) &&
      isIn([...held, ...(ends ? stableDeposits(ends.first) : [])], deposit)
    );
  });

/** What the deposits brought over a bar of a chart: the interest exchanges paid and how the rest grew. */
export type BarIncome = {
  /** Both together; null when none of the deposits can be told. */
  usd: Decimal | null;
  paidUsd: Decimal;
  grownUsd: Decimal;
  /** The ones it is without. */
  untold: DepositKey[];
};

/**
 * Of a bar, as `earnedBetween` counts the deposits: whatever the days, so a short one tells too,
 * and a protocol may have lost a little on a day.
 */
export function barIncome(
  yields: { deposit: DepositKey; brought: Yield | null }[],
  feeds: InterestFeed[],
): BarIncome {
  const told = yields.flatMap(({ deposit, brought }) =>
    brought ? [{ paid: feedOf(feeds, deposit) !== null, usd: brought.incomeUsd }] : [],
  );
  const of = (paid: boolean) => sum(told.filter((one) => one.paid === paid).map(({ usd }) => usd));
  return {
    usd: told.length === 0 && yields.length > 0 ? null : sum(told.map(({ usd }) => usd)),
    paidUsd: of(true),
    grownUsd: of(false),
    untold: yields.filter(({ brought }) => brought === null).map(({ deposit }) => deposit),
  };
}
