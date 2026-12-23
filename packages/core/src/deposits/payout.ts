import type { DepositKey } from "./deposit.ts";
import { type Decimal, sum, ZERO } from "../common/decimal.ts";
import { reward, type Trade } from "../trades/trade.ts";
import type { TimeWindow } from "../trades/tradeHistory.ts";
import type { Yield } from "./yield.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/**
 * What an exchange tells the interest of by itself, a kind of its deposits: `Flexible Savings`. A
 * history of its own, kept with it, so that the income stays when the exchange is gone.
 */
export type InterestFeed = Omit<DepositKey, "asset"> & {
  /** Paid each day, so that the days and what they were paid on tell an APY. */
  daily: boolean;
  /** Null: nothing is loaded yet. */
  syncedTo: number | null;
};

/** Interest that was paid, in the coin of the deposit. */
export type Payout = DepositKey & {
  /** Of Earn: a coin may be in several, each with money of its own. */
  product: string | null;
  qty: Decimal;
  /** What it was paid on. */
  principal: Decimal;
  at: number;
};
/** `externalId`: the exchange's, its own in each feed: the same one never counts twice. */
export type ImportedPayout = Omit<Payout, "accountId" | "protocol"> & { externalId: string };

/**
 * The trades with the interest Earn paid in coins (not in dollars: that is the income of a deposit),
 * each a reward of its own, oldest first.
 */
// shortcut: each day's interest is a step of every pass over the trades, about 0.7 ms a year per
// coin (measured 18.12.2026); store its sum per coin up to a day once that is felt in the CPU.
export const withInterest = (trades: Trade[], paid: Pick<Payout, "asset" | "qty" | "at">[]) =>
  [...trades, ...paid.map(reward)].toSorted((a, b) => a.at - b.at);

/** Who tells of the interest of this deposit; null: it is seen by how the deposit grows. */
export const feedOf = (
  feeds: InterestFeed[],
  { accountId, protocol }: Omit<DepositKey, "asset">,
): InterestFeed | null =>
  feeds.find((feed) => feed.accountId === accountId && feed.protocol === protocol) ?? null;

/** What pays each day has done so by one o'clock UTC: Bybit, between 00:15 and 00:45. */
const PAID_BY = HOUR;
/** The last day, counted from 1970, that has been paid for certain by this time. */
const paidDay = (at: number) => Math.floor((at - PAID_BY) / DAY);

/** Syncs that failed this long leave a hole, the first load a larger one. */
const MAX_DAYS_BEHIND = 2;

/** Where `payoutYield` looks: more than the period, for what is not paid or not loaded yet. */
export const payoutRange = ({ from, to }: TimeWindow): TimeWindow => ({
  from: from - (MAX_DAYS_BEHIND + 1) * DAY,
  to,
});

/** `dated`: somebody named the day it starts with. */
export type IncomePeriod = TimeWindow & { dated: boolean };

/** The days of payment in a period, as far as they are loaded; the last is before the first in none. */
function paidDays({ from, to, dated }: IncomePeriod, syncedTo: number) {
  const last = Math.min(paidDay(to), paidDay(syncedTo));
  const late = dated ? 0 : paidDay(to) - last;
  return { first: Math.ceil((from - PAID_BY) / DAY) - late, last };
}

/**
 * Whether a feed that pays each day has no day in the period: 24 hours are without one until the
 * day's interest is loaded.
 */
export function hasNoPaidDay({ daily, syncedTo }: InterestFeed, period: IncomePeriod): boolean {
  if (!daily || syncedTo === null) return false;
  const { first, last } = paidDays(period, syncedTo);
  return last < first;
}

/**
 * By the days of payment: a week is seven of them, the last one that is loaded included; a dated
 * period has none before its start. Null while the history is loading. `payouts`: of one deposit,
 * within the `payoutRange`.
 */
export function payoutYield(
  { daily, syncedTo }: Pick<InterestFeed, "daily" | "syncedTo">,
  payouts: Payout[],
  period: IncomePeriod,
  priceUsd: Decimal,
): Yield | null {
  if (syncedTo === null || paidDay(period.to) - paidDay(syncedTo) > MAX_DAYS_BEHIND) return null;
  const { first, last } = paidDays(period, syncedTo);
  const byDay = Map.groupBy(payouts, ({ at }) => Math.floor(at / DAY));
  const days = [...byDay].filter(([day]) => day >= first && day <= last);
  // The same money may be paid for twice a day: the base rate and the bonus.
  const capital = days.flatMap(([, paid]) =>
    [...Map.groupBy(paid, ({ product }) => product).values()].map((ofProduct) =>
      largest(ofProduct.map(({ principal }) => principal)),
    ),
  );
  const qty = sum(days.flatMap(([, paid]) => paid.map((payout) => payout.qty)));
  return {
    days: days.length === 0 ? 0 : last - Math.min(...days.map(([day]) => day)) + 1,
    incomeUsd: qty.times(priceUsd),
    capitalDaysUsd: daily ? sum(capital).times(priceUsd) : null,
  };
}

const largest = (numbers: Decimal[]): Decimal =>
  numbers.reduce((most, number) => (number.gt(most) ? number : most), ZERO);
