import type { Account } from "@stackwatch/core/portfolio/allocation";
import { ZERO } from "@stackwatch/core/common/decimal";
import { bucketsOf, UNITS } from "@stackwatch/core/charts/bucket";
import {
  type DepositKey,
  depositName,
  distinctDeposits,
  isSameDeposit,
  paidIn,
  stableDeposits,
  stableTotals,
} from "@stackwatch/core/deposits/deposit";
import { type DepositsAt, growthRange } from "@stackwatch/core/deposits/growth";
import { type HistoryPeriod, upTo } from "@stackwatch/core/charts/history";
import {
  type BarIncome,
  barIncome,
  depositYield,
  incomeDeposits,
} from "@stackwatch/core/deposits/income";
import {
  feedOf,
  type IncomePeriod,
  type InterestFeed,
  type Payout,
  payoutRange,
} from "@stackwatch/core/deposits/payout";
import { pnlPeriod } from "@stackwatch/core/charts/period";
import type { Snapshot } from "@stackwatch/core/portfolio/snapshot";
import type { TimeWindow } from "@stackwatch/core/trades/tradeHistory";
import type { Transfer } from "@stackwatch/core/deposits/transfer";
import { incomeOf, isEnough, totalIncome } from "@stackwatch/core/deposits/yield";
import { yieldsIn } from "./earned.ts";

/** What these use cases need from storage; `db/` provides it. */
export type DepositHistory = {
  /** The deposits of the first and the last snapshot in a period; null when there is none. */
  ends(
    period: TimeWindow,
  ): Promise<{ first: DepositsAt; last: DepositsAt & Pick<Snapshot, "accounts"> } | null>;
  /**
   * The first snapshot in each period which has its deposit; null when none has. One that was opened
   * and closed within a day (UTC) is not looked for.
   */
  beginnings(asked: { deposit: DepositKey; period: TimeWindow }[]): Promise<(DepositsAt | null)[]>;
};
export type StablePayouts = {
  /** Oldest first. */
  ofStables(range: TimeWindow): Promise<{ payouts: Payout[]; feeds: InterestFeed[] }>;
};
export type Moves = { list(): Promise<Transfer[]> };
type Ports = {
  snapshots: {
    latest(): Promise<Snapshot | null>;
    /** As `PortfolioHistory` has them. */
    taken(): Promise<{ first: number; last: number } | null>;
    lastBy(times: number[]): Promise<(Snapshot | null)[]>;
  };
  history: DepositHistory;
  payouts: StablePayouts;
  transfers: Moves;
  accounts: { oldestFirst(): Promise<Account[]> };
};

const DAY = 24 * 3_600_000;
/** A bar with no two snapshots in it. */
const NO_BAR: BarIncome = { usd: null, paidUsd: ZERO, grownUsd: ZERO, untold: [] };

export const stableUseCases = ({ snapshots, history, payouts, transfers, accounts }: Ports) => {
  /** `asset`: in capitals. Of each deposit in dollars that there is or was in the period: what it brought. */
  async function deposits(period: IncomePeriod, asset?: string) {
    const [snapshot, ends, paid, moves, places] = await Promise.all([
      snapshots.latest(),
      history.ends(growthRange(period)),
      payouts.ofStables(payoutRange(period)),
      transfers.list(),
      accounts.oldestFirst(),
    ]);
    const held = snapshot ? stableDeposits(snapshot) : [];
    const data = { ...paid, period, ends, held, transfers: moves };
    const found = incomeDeposits(data);
    const isAsked = (one: DepositKey) => asset === undefined || one.asset.toUpperCase() === asset;
    const late = found.late.filter(isAsked);
    const beginnings = await history.beginnings(
      late.map((deposit) => ({ deposit, period: growthRange(period) })),
    );
    const yields = found.deposits
      .filter(isAsked)
      .map((key) => ({ key, yield: depositYield(key, data, beginnings) }))
      // Closed before the period: its last interest is only within what is read around it.
      .filter((one) => one.yield?.days || held.some((two) => isSameDeposit(one.key, two)));
    return { snapshot, places, held, yields, feeds: paid.feeds };
  }

  async function over(period: IncomePeriod, asset?: string) {
    const { snapshot, places, held, yields, feeds } = await deposits(period, asset);
    if (!snapshot) return null;
    const income = totalIncome(yields.flatMap((one) => one.yield ?? []));
    return {
      ...stableTotals(snapshot),
      income,
      /** When the `days` of the income began, by whole days. */
      since: income && period.to - income.days * DAY,
      deposits: yields
        .map(({ key, yield: brought }) => {
          const now = held.find((one) => isSameDeposit(one, key));
          return {
            ...key,
            account: places.find(({ id }) => id === key.accountId)?.name ?? key.accountId,
            paidIn: paidIn(key.asset),
            /** An exchange tells the interest itself; of any other deposit a person writes the moves down. */
            byHand: feedOf(feeds, key) === null,
            qty: now?.qty ?? ZERO,
            valueUsd: now ? now.valueUsd : ZERO,
            stale: now?.stale ?? false,
            /** Null for one that is closed, or not in a wallet. */
            parts: now?.parts ?? null,
            /** Null when it cannot be told: the history is loading, or there is no price. */
            days: brought?.days ?? null,
            /** Null when it is of less than a week. */
            income: brought && isEnough(brought) ? incomeOf(brought) : null,
          };
        })
        .toSorted((a, b) => (b.valueUsd ?? ZERO).comparedTo(a.valueUsd ?? ZERO) ?? 0),
    };
  }

  return {
    /**
     * The income of each day, week or month of a period, the last one up to now; null before the
     * first snapshot. Each bar from the last snapshot before it to its own last one: they add up.
     */
    incomeBy: async (period: HistoryPeriod, now: number) => {
      const taken = await snapshots.taken();
      if (!taken) return null;
      const buckets = bucketsOf(period, now, taken.first);
      const ends = [buckets[0]?.from ?? now, ...buckets.map(({ to }) => to)];
      // Not before the first snapshot: its bar starts with it.
      const found = await snapshots.lastBy(ends.map((at) => Math.max(at, taken.first)));
      const pairs = buckets.flatMap((bucket, i) => {
        const [before, after] = [found[i], found[i + 1]];
        return before && after && before.takenAt < after.takenAt
          ? [
              [
                { bucket, snapshot: before },
                { bucket, snapshot: after },
              ] as const,
            ]
          : [];
      });
      const spans = await yieldsIn(
        pairs.map(([before, after]) => [before, after]),
        { deposits: history, payouts, transfers },
      );
      const bars = buckets.map((bucket) => {
        const span = spans.find(({ before }) => before.bucket === bucket);
        return { ...bucket, ...(span ? barIncome(span.yields, span.data.feeds) : NO_BAR) };
      });
      return {
        unit: UNITS[period],
        bars,
        untold: distinctDeposits(bars.flatMap(({ untold }) => untold)).map(depositName),
      };
    },
    /** Up to now; null before the first snapshot. */
    // shortcut: "All" reads every payout and the deposits of every day: about 124,000 rows of D1 on
    // 5 years of snapshots, and 10 ms of CPU after two years of payouts (2200). "Overview" asks for
    // it too, but not every 5 minutes; store the sum of a day with each payout when that is felt.
    over: async (period: HistoryPeriod, now: number) =>
      over({ ...upTo(period, now), dated: false }),
    /** As `pnl` of the assets: the last 30 days when nobody says. Throws a `Refusal`. */
    pnl: async (
      {
        asset,
        ...asked
      }: { asset?: string | undefined; from?: number | undefined; to?: number | undefined },
      now: number,
    ) => {
      const { from, to } = pnlPeriod(asked, now);
      return over({ from, to: Math.min(to, now), dated: asked.from !== undefined }, asset);
    },
  };
};
export type StableUseCases = ReturnType<typeof stableUseCases>;
