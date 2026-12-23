import { assetCostsAt } from "../trades/cost.ts";
import { type DepositKey, depositName } from "../deposits/deposit.ts";
import { type Decimal, decimal, sum, ZERO } from "../common/decimal.ts";
import { type TotalPnl, totalPnl } from "../portfolio/pnl.ts";
import { shareOf, type Snapshot } from "../portfolio/snapshot.ts";
import type { Trade } from "../trades/trade.ts";
import type { Yield } from "../deposits/yield.ts";

/** One end of a period: a snapshot, and what the coins had brought by then. */
export type Moment = {
  snapshot: Snapshot;
  /** Null while no coin was bought. */
  pnl: TotalPnl | null;
  /** Whether all the trades up to the snapshot are there. */
  tradesLoaded: boolean;
};

/** `ends`: oldest first, in one pass over the trades. `tradesUpTo`: as in `holdings`. */
export function momentsOf<T extends Pick<Moment, "snapshot">>(
  ends: T[],
  trades: Trade[],
  tradesUpTo: number | null,
): (T & Moment)[] {
  const costs = assetCostsAt(
    trades,
    ends.map(({ snapshot }) => snapshot.takenAt),
  );
  return ends.map((end, i) => ({
    ...end,
    pnl: totalPnl(end.snapshot, costs[i] ?? [], tradesUpTo),
    tradesLoaded: tradesUpTo !== null && tradesUpTo >= end.snapshot.takenAt,
  }));
}

/**
 * What the money has brought by itself between two snapshots: what was put in or taken out is not in
 * it. Each is null when it is not known.
 */
export type Earned = {
  /** How much the PnL of the coins has moved. Null also when one has a price at one end only. */
  coinsUsd: Decimal | null;
  /** The income of the deposits in dollars, without the `untold`. */
  stablesUsd: Decimal | null;
  /** The deposits whose income nobody can tell yet. */
  untold: DepositKey[];
};

type PnlEnd = Pick<TotalPnl, "totalUsd" | "unpriced">;

/**
 * `before`, `after`: the PnL at the ends, null while no coin was bought. `yields`: of every deposit
 * in between, less than 7 days too: it is a part of a sum here, not a yield to judge by.
 */
export function earnedBetween(
  before: PnlEnd | null,
  after: PnlEnd | null,
  yields: { deposit: DepositKey; brought: Yield | null }[],
): Earned {
  const [start, end] = [before, after].map((pnl) => (pnl ? pnl.totalUsd : ZERO));
  const told = yields.flatMap(({ brought }) => brought?.incomeUsd ?? []);
  return {
    // Without a price at one end, all that a coin had gained by then would look lost or earned.
    coinsUsd: start && end && hasSameUnpriced(before, after) ? end.minus(start) : null,
    stablesUsd: told.length === 0 && yields.length > 0 ? null : sum(told),
    untold: yields.filter(({ brought }) => brought === null).map(({ deposit }) => deposit),
  };
}

/** What one coin brought, or the deposits of a coin in one protocol: `protocol` is null for a coin. */
export type GainPart = { asset: string; protocol: string | null; usd: Decimal };

/**
 * What `earnedBetween` adds up, coin by coin and deposit by deposit, the largest move first. When
 * its `coinsUsd` and `stablesUsd` are known, the parts add up to them, but for what is left out: a
 * move of less than half a cent, which would show as $0.00.
 */
export function gainParts(
  before: TotalPnl | null,
  after: TotalPnl | null,
  yields: { deposit: DepositKey; brought: Yield | null }[],
): GainPart[] {
  const [start, end] = [coinPnlOf(before), coinPnlOf(after)];
  const coins = [...new Set([...start.keys(), ...end.keys()])].map((asset) => ({
    asset,
    protocol: null,
    usd: (end.get(asset) ?? ZERO).minus(start.get(asset) ?? ZERO),
  }));
  const told = yields.flatMap(({ deposit, brought }) => (brought ? [{ deposit, brought }] : []));
  // The same coin in the same protocol, in two wallets, is one line to a person.
  const deposits = [...Map.groupBy(told, ({ deposit }) => depositName(deposit)).values()].flatMap(
    (same) =>
      same[0]
        ? [
            {
              asset: same[0].deposit.asset,
              protocol: same[0].deposit.protocol,
              usd: sum(same.map(({ brought }) => brought.incomeUsd)),
            },
          ]
        : [],
  );
  return [...coins, ...deposits]
    .filter(({ usd }) => usd.abs().gte(HALF_CENT))
    .toSorted((a, b) => b.usd.abs().comparedTo(a.usd.abs()) ?? 0);
}

const HALF_CENT = decimal("0.005");

/** As `totalPnl` sums them: a coin without a price has only its realized PnL in it. */
const coinPnlOf = (pnl: TotalPnl | null) =>
  new Map(
    (pnl?.coins ?? []).map(({ asset, realizedUsd, unrealizedUsd }) => [
      asset,
      unrealizedUsd ? realizedUsd.plus(unrealizedUsd) : realizedUsd,
    ]),
  );

function hasSameUnpriced(before: PnlEnd | null, after: PnlEnd | null): boolean {
  const [atStart, atEnd] = [before?.unpriced ?? [], after?.unpriced ?? []];
  return atStart.length === atEnd.length && atStart.every((asset) => atEnd.includes(asset));
}

/** Coins and deposits together. Null when either is not known: a part would pass for the whole. */
export type Gain = {
  usd: Decimal | null;
  /** Of what the portfolio was worth at the start; null when that was nothing, or a debt. */
  ratio: Decimal | null;
};

export function gainOf(
  { coinsUsd, stablesUsd }: Pick<Earned, "coinsUsd" | "stablesUsd">,
  start: Snapshot,
): Gain {
  const usd = coinsUsd && stablesUsd && coinsUsd.plus(stablesUsd);
  return { usd, ratio: usd && shareOf(usd, start) };
}

/** Why what the coins have brought may be wrong. Empty lists: it is not. */
export type CoinDoubts = {
  tradesLoading: boolean;
  /** Bought and held, with no price at one of the ends. */
  unpriced: string[];
  /** Coins there is more or less of than the trades add up to. */
  differing: string[];
};

export function coinDoubts(before: Moment, after: Moment): CoinDoubts {
  const ends = [before, after];
  const named = (list: "unpriced" | "differing") => [
    ...new Set(ends.flatMap(({ pnl }) => pnl?.[list] ?? [])),
  ];
  return {
    tradesLoading: ends.some(({ tradesLoaded }) => !tradesLoaded),
    unpriced: named("unpriced"),
    differing: named("differing"),
  };
}
