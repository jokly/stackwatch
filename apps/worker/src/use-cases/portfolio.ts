import {
  type Account,
  byAccount,
  byAsset,
  byKind,
  positionsByAccount,
  unpricedAssets,
} from "@stackwatch/core/portfolio/allocation";
import { type ChangePeriod, changeWindows, startsOf } from "@stackwatch/core/charts/change";
import { assetCosts } from "@stackwatch/core/trades/cost";
import { depositName, distinctDeposits } from "@stackwatch/core/deposits/deposit";
import {
  type CoinDoubts,
  coinDoubts,
  type Gain,
  gainOf,
  momentsOf,
} from "@stackwatch/core/capital/earned";
import {
  type HistoryPeriod,
  type HistoryRange,
  historyRange,
} from "@stackwatch/core/charts/history";
import { marksOf } from "@stackwatch/core/charts/bucket";
import {
  type Mark,
  type PerformancePoint,
  performanceOf,
  stepsOf,
  type TradeSum,
} from "@stackwatch/core/charts/performance";
import { period } from "@stackwatch/core/charts/period";
import { totalPnl } from "@stackwatch/core/portfolio/pnl";
import type { Snapshot, SnapshotTotal } from "@stackwatch/core/portfolio/snapshot";
import type { SnapshotSums } from "@stackwatch/core/charts/sums";
import { isHistoryComplete, type TimeWindow } from "@stackwatch/core/trades/tradeHistory";
import type { TradedAssets } from "./assets.ts";
import { type EarnedIn, earnedIn, yieldsIn } from "./earned.ts";
import type { DepositHistory, Moves, StablePayouts } from "./stables.ts";

/** What these use cases need from storage; `db/snapshots.ts` and `db/accounts.ts` provide it. */
export type PortfolioHistory = {
  latest(): Promise<Snapshot | null>;
  /** When the first and the latest snapshot were taken. */
  taken(): Promise<{ first: number; last: number } | null>;
  /** Oldest first: up to the latest one, or to the last one before `to`; the first `limit`. */
  totals(range: HistoryRange & { to?: number; limit?: number }): Promise<SnapshotTotal[]>;
  totalsIn(windows: TimeWindow[]): Promise<SnapshotTotal[]>;
  /** As `totals`; null of what is not counted yet. */
  sums(range: HistoryRange): Promise<
    (Pick<SnapshotTotal, "takenAt" | "status"> & {
      [Sum in "pnl" | "kinds"]: SnapshotSums[Sum] | null;
    })[]
  >;
  /** The last snapshot by each time; null when there was none yet. */
  lastBy(times: number[]): Promise<(Snapshot | null)[]>;
  /** When the last snapshot was taken whose PnL is counted. */
  countedTo(): Promise<number | null>;
  /** The last snapshots by these times, each once, oldest first. */
  marks(times: number[]): Promise<Mark[]>;
};
export type TradeSums = {
  /** After `from`, through `to`, oldest first; Earn's interest in coins is not in it. */
  between(range: TimeWindow): Promise<TradeSum[]>;
};
export type PortfolioAccounts = {
  oldestFirst(): Promise<(Account & { kind: "exchange" | "wallet" | "manual" })[]>;
};

/** The points of one answer: a year of days, 15 days of hours. */
const HISTORY_PAGE = 366;

type Ports = {
  snapshots: PortfolioHistory;
  accounts: PortfolioAccounts;
  trades: TradedAssets & TradeSums;
  deposits: Pick<DepositHistory, "beginnings">;
  payouts: StablePayouts;
  transfers: Moves;
};

/** What the money has brought over a period, and why that may be wrong, besides the `status`. */
export type EarnedOver = Gain & {
  doubts: CoinDoubts & {
    /** A source did not answer for the snapshot the period starts with. */
    startPartial: boolean;
    /** As `isInterestLate`. */
    interestLate: boolean;
    /** The deposits whose income is not known: `USDT in Flexible Savings`. */
    untold: string[];
  };
};

function earnedOver({ before, after, untold, interestLate, ...brought }: EarnedIn): EarnedOver {
  return {
    ...gainOf(brought, before.snapshot),
    doubts: {
      ...coinDoubts(before, after),
      startPartial: before.snapshot.status === "partial",
      interestLate,
      untold: untold.map(depositName),
    },
  };
}

export const portfolioUseCases = ({ snapshots, accounts, trades, ...incomes }: Ports) => ({
  /** By the latest snapshot; null before the first one. */
  summary: async (now: number) => {
    const snapshot = await snapshots.latest();
    if (!snapshot) return null;
    const [earlier, places, all, syncedTo] = await Promise.all([
      snapshots.totalsIn(changeWindows(snapshot.takenAt)),
      accounts.oldestFirst(),
      trades.oldestFirst(),
      trades.syncedTo(),
    ]);
    const starts = startsOf(snapshot.takenAt, earlier);
    const found = await snapshots.lastBy(starts.map(({ takenAt }) => takenAt));
    const before = starts.flatMap(({ period: over }, i) =>
      found[i] ? [{ over, snapshot: found[i] }] : [],
    );
    const moments = momentsOf([...before, { over: null, snapshot }], all, syncedTo);
    const latest = moments.at(-1);
    const spans = latest
      ? await earnedIn(
          moments.slice(0, -1).map((start) => [start, latest]),
          incomes,
        )
      : [];
    const spanOf = (over: ChangePeriod) => spans.find((one) => one.before.over === over);
    const earned = (over: ChangePeriod) => {
      const span = spanOf(over);
      return span ? earnedOver(span) : null;
    };
    const day = earned("24h");
    // Rarely is there a trade after the snapshot: the costs are not counted twice for nothing.
    const isTradedSince = all.some(({ at }) => at > snapshot.takenAt);
    return {
      takenAt: snapshot.takenAt,
      status: snapshot.status,
      totalUsd: snapshot.totalUsd,
      earned: { "24h": day, "7d": earned("7d"), "30d": earned("30d") },
      /** What `earned["24h"]` is made of; null with its `usd`. */
      earned24hParts: (day?.usd && spanOf("24h")?.parts()) ?? null,
      historyComplete: isHistoryComplete(syncedTo, now),
      pnl: latest && !isTradedSince ? latest.pnl : totalPnl(snapshot, assetCosts(all), syncedTo),
      byAsset: byAsset(snapshot),
      byAccount: byAccount(snapshot, places),
      byKind: byKind(snapshot),
      unpriced: unpricedAssets(snapshot),
    };
  },
  /** What each account has by the latest snapshot; null before the first one. */
  positions: async () => {
    const [snapshot, places] = await Promise.all([snapshots.latest(), accounts.oldestFirst()]);
    return (
      snapshot && {
        takenAt: snapshot.takenAt,
        status: snapshot.status,
        accounts: positionsByAccount(snapshot, places),
      }
    );
  },
  /** The value over a period that ends with the latest snapshot, oldest first. */
  history: async (over: HistoryPeriod) => {
    const taken = await snapshots.taken();
    return taken ? snapshots.totals(historyRange(over, taken)) : [];
  },
  /** What the charts show besides the value, at the same points. */
  sums: async (over: HistoryPeriod) => {
    const taken = await snapshots.taken();
    return taken ? snapshots.sums(historyRange(over, taken)) : [];
  },
  /**
   * How the portfolio and its coins grew over the period against BTC and ETH: a point a day, a week
   * past 90 days. `counting`: the latest snapshots are not in it yet. `untold`: the deposits some
   * step is without.
   */
  // shortcut: counted at each request, 9 to 11.5 ms of CPU for "All" on five years of snapshots with
  // 500 to 2000 trades; store the growth of a week with its last snapshot before that, by 2030.
  performance: async (
    over: HistoryPeriod,
  ): Promise<{ points: PerformancePoint[]; counting: boolean; untold: string[] }> => {
    const [taken, to] = await Promise.all([snapshots.taken(), snapshots.countedTo()]);
    if (!taken) return { points: [], counting: false, untold: [] };
    const { from } = historyRange(over, taken);
    const counting = to !== taken.last;
    if (to === null || to <= from) return { points: [], counting, untold: [] };
    const marks = await snapshots.marks(marksOf({ from, to }));
    const [spans, traded] = await Promise.all([
      yieldsIn(stepsOf(marks), incomes),
      trades.between({ from: marks[0]?.snapshot.takenAt ?? from, to }),
    ]);
    const grown = spans.map(({ before, after, yields }) => ({
      step: [before, after] as const,
      yields,
    }));
    const untold = grown.flatMap(({ yields }) =>
      yields.filter(({ brought }) => brought === null).map(({ deposit }) => deposit),
    );
    return {
      points: performanceOf(marks, grown, traded),
      counting,
      untold: distinctDeposits(untold).map(depositName),
    };
  },
  /**
   * The value from `from` until `to`, oldest first. `next` is the `from` of the rest, when there
   * is more than one answer takes. Throws a `Refusal`.
   */
  historyPage: async ({ from, to, step }: HistoryRange & { to: number }) => {
    // One more than is given: it tells where the rest starts.
    const limit = HISTORY_PAGE + 1;
    const found = await snapshots.totals({ ...period(from, to), step, limit });
    return {
      points: found.slice(0, HISTORY_PAGE),
      next: found[HISTORY_PAGE]?.takenAt ?? null,
    };
  },
});
export type PortfolioUseCases = ReturnType<typeof portfolioUseCases>;
