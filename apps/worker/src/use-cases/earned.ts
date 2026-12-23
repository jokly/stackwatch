import { type DepositKey, stableDeposits } from "@stackwatch/core/deposits/deposit";
import {
  type Earned,
  earnedBetween,
  type GainPart,
  gainParts,
  type Moment,
} from "@stackwatch/core/capital/earned";
import {
  depositYield,
  incomeDeposits,
  type IncomeData,
  isInterestLate,
} from "@stackwatch/core/deposits/income";
import { payoutRange } from "@stackwatch/core/deposits/payout";
import type { TimeWindow } from "@stackwatch/core/trades/tradeHistory";
import type { Yield } from "@stackwatch/core/deposits/yield";
import type { DepositHistory, Moves, StablePayouts } from "./stables.ts";

type Ports = {
  deposits: Pick<DepositHistory, "beginnings">;
  payouts: StablePayouts;
  transfers: Moves;
};
/** `interestLate`: as `isInterestLate`. `parts`: counted only when asked for, as `gainParts`. */
export type EarnedIn<T extends Moment = Moment> = Earned & {
  before: T;
  after: T;
  interestLate: boolean;
  parts: () => GainPart[];
};

/**
 * What the money has brought over each period, from its first moment to its last. The periods come
 * by their start, oldest first, and may overlap; the last one ends last.
 */
export async function earnedIn<T extends Moment>(
  periods: (readonly [before: T, after: T])[],
  ports: Ports,
): Promise<EarnedIn<T>[]> {
  const spans = await yieldsIn(periods, ports);
  return spans.map(({ before, after, data, yields }) => ({
    before,
    after,
    ...earnedBetween(before.pnl, after.pnl, yields),
    interestLate: isInterestLate(yields, data),
    parts: () => gainParts(before.pnl, after.pnl, yields),
  }));
}

/** What each deposit in dollars brought over each period, as `earnedIn` takes them. */
export async function yieldsIn<T extends Pick<Moment, "snapshot">>(
  periods: (readonly [before: T, after: T])[],
  { deposits, payouts, transfers }: Ports,
): Promise<
  {
    before: T;
    after: T;
    data: IncomeData;
    yields: { deposit: DepositKey; brought: Yield | null }[];
  }[]
> {
  const [first, last] = [periods[0]?.[0], periods.at(-1)?.[1]];
  if (!first || !last) return [];
  const whole = { from: first.snapshot.takenAt, to: last.snapshot.takenAt };
  const [paid, moves] = await Promise.all([
    payouts.ofStables(throughLastDay(whole)),
    transfers.list(),
  ]);
  let start = 0;
  /** Of the next period: the history is gone through once, not for each of them. */
  const paidIn = ({ from, to }: TimeWindow) => {
    while ((paid.payouts[start]?.at ?? from) < from) start += 1;
    const rest = paid.payouts.slice(start);
    const end = rest.findIndex(({ at }) => at >= to);
    return end === -1 ? rest : rest.slice(0, end);
  };
  const spans = periods.map(([before, after]) => {
    const period = { from: before.snapshot.takenAt, to: after.snapshot.takenAt, dated: true };
    const data: IncomeData = {
      period,
      ends: { first: before.snapshot, last: after.snapshot },
      held: stableDeposits(after.snapshot),
      payouts: paidIn(throughLastDay(period)),
      feeds: paid.feeds,
      transfers: moves,
    };
    return { before, after, data, ...incomeDeposits(data) };
  });
  const asked = spans.flatMap(({ late, data: { period } }) =>
    late.map((deposit) => ({ deposit, period })),
  );
  const found = await deposits.beginnings(asked);
  return spans.map(({ before, after, data, deposits: held }) => {
    const beginnings = found.filter((_, i) => asked[i]?.period === data.period);
    const yields = held.map((deposit) => ({
      deposit,
      brought: depositYield(deposit, data, beginnings),
    }));
    return { before, after, data, yields };
  });
}

const DAY = 24 * 3_600_000;
/**
 * Interest goes to a period by its day, so what comes later on the last one is read too: the next
 * period starts with the day after it.
 */
const throughLastDay = ({ from, to }: TimeWindow): TimeWindow =>
  payoutRange({ from, to: to + DAY });
