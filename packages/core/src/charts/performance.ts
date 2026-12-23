import { isStable } from "../assets/asset.ts";
import { CRUMBS_USD } from "../trades/cost.ts";
import { type Decimal, decimal, ZERO } from "../common/decimal.ts";
import type { DepositKey } from "../deposits/deposit.ts";
import { earnedBetween } from "../capital/earned.ts";
import type { IndexPrices, Snapshot } from "../portfolio/snapshot.ts";
import type { PnlPoint, SnapshotSums } from "./sums.ts";
import type { Trade } from "../trades/trade.ts";
import type { Yield } from "../deposits/yield.ts";

/**
 * A snapshot the growth is counted by. Its `positions` may be only the dollars: the
 * coins are in the sums. Null sums: not counted yet.
 */
export type Mark = {
  snapshot: Snapshot & IndexPrices;
  pnl: PnlPoint | null;
  kinds: SnapshotSums["kinds"] | null;
  unpriced: SnapshotSums["unpriced"];
};
/** What a line of the chart is of. */
export type Growing = "portfolio" | "coins";
export type PerformancePoint = Pick<Snapshot, "takenAt" | "status"> &
  /** Ratios to the start of the period: 0.05 is 5% up. Null: not known, or nothing was held yet. */
  Record<Growing | "btc" | "eth", Decimal | null> & {
    /** What starts anew here, as high as it was: how it grew since its point before is not known. */
    breaks: Growing[];
  };

/** From one snapshot to the next one that can be compared with it. */
export type Step = readonly [before: Mark, after: Mark];
type Yields = { deposit: DepositKey; brought: Yield | null }[];

const ONE = decimal("1");

/**
 * The steps of the growth, oldest first. A mark whose PnL is not known is passed over, and so are
 * those where more coins are without a price than at the start of the step, however many: it goes on
 * to the next with the same ones, when the price is back. When another comes first, or none, the step
 * cannot be told and is left out, and the line goes on from the next mark.
 */
export function stepsOf(marks: Mark[]): Step[] {
  const known = marks.filter(({ pnl }) => pnl && totalOf(pnl).totalUsd);
  const steps: Step[] = [];
  for (let i = 0; i < known.length - 1;) {
    const here = known[i];
    const missing = here?.unpriced ?? [];
    const next = known.findIndex((one, j) => j > i && !lacksMore(one, missing));
    const after = known[next];
    const isSame = after && lacksAll(after, missing);
    if (here && isSame) steps.push([here, after]);
    i = isSame ? next : i + 1;
  }
  return steps;
}
const lacksAll = ({ unpriced }: Mark, coins: string[]): boolean =>
  coins.every((coin) => unpriced?.includes(coin));
const lacksMore = (mark: Mark, coins: string[]): boolean =>
  lacksAll(mark, coins) && (mark.unpriced ?? []).length > coins.length;

/** As `earnedBetween` takes it: a PnL of zero while no coin was bought. */
const totalOf = ({ totalUsd, realizedUsd }: PnlPoint) => ({
  totalUsd: realizedUsd === null ? ZERO : totalUsd,
});

/** Null while more is owed than held: there are no shares to tell it by. */
const coinsUsd = ({ snapshot, kinds }: Mark): Decimal | null =>
  kinds?.coins?.times(snapshot.totalUsd) ?? null;

/** Null shares: more is owed than held. */
const hasDebt = ({ snapshot, kinds }: Mark): boolean =>
  !kinds?.debts?.times(snapshot.totalUsd).abs().lt(CRUMBS_USD);

/**
 * How the portfolio and its coins grew by themselves, against BTC and ETH, from the first mark on.
 * `steps`: as `stepsOf` gives them, with what the deposits brought. `trades`: of the time of the
 * steps, oldest first.
 */
export function performanceOf(
  marks: Mark[],
  steps: { step: Step; yields: Yields }[],
  trades: TradeSum[],
): PerformancePoint[] {
  const portfolio = lineFrom();
  const coins = lineFrom();
  const boughtIn = mostBought(trades);
  for (const { step, yields } of steps) {
    const [before, after] = step;
    const unpriced: string[] = [];
    const earned = earnedBetween(
      before.pnl && { ...totalOf(before.pnl), unpriced },
      after.pnl && { ...totalOf(after.pnl), unpriced },
      yields,
    );
    const both = earned.coinsUsd && earned.stablesUsd && earned.coinsUsd.plus(earned.stablesUsd);
    const ofCoins = baseOf(earned.coinsUsd, [coinsUsd(before), coinsUsd(after)], boughtIn(step));
    const ofAll = baseOf(both, [before.snapshot.totalUsd, after.snapshot.totalUsd], ZERO);
    // Money that came for the coins and left within the step is seen only by them. Coins bought with
    // a loan are more than the portfolio itself.
    const least = step.some(hasDebt) ? null : ofCoins;
    portfolio.grow(step, both, ofAll && least ? larger(ofAll, least) : ofAll);
    coins.grow(step, earned.coinsUsd, ofCoins);
  }
  const btc = priceLine(marks.map(({ snapshot }) => snapshot.btcUsd));
  const eth = priceLine(marks.map(({ snapshot }) => snapshot.ethUsd));
  return marks.map((mark, i) => ({
    takenAt: mark.snapshot.takenAt,
    status: mark.snapshot.status,
    portfolio: portfolio.at(mark),
    coins: coins.at(mark),
    btc: btc[i] ?? null,
    eth: eth[i] ?? null,
    breaks: [
      ...(portfolio.breaksAt(mark) ? (["portfolio"] as const) : []),
      ...(coins.breaksAt(mark) ? (["coins"] as const) : []),
    ],
  }));
}

/**
 * What a step earned by: the value at its start and what was put in, `within` it or by its ends. What
 * was put in earned too; what was taken out may have, so it stays in.
 */
function baseOf(
  earned: Decimal | null,
  [start, end]: [Decimal | null, Decimal | null],
  within: Decimal,
): Decimal | null {
  if (!earned || !start || !end) return null;
  return start.plus(larger(ZERO, larger(end.minus(start).minus(earned), within)));
}
const larger = (a: Decimal, b: Decimal): Decimal => (a.gt(b) ? a : b);

/** The growth of the steps one upon another. Only the ends of a step that is known have a place on it. */
function lineFrom() {
  const levels = new Map<Mark, Decimal>();
  const breaks = new Set<Mark>();
  let level = ONE;
  return {
    // shortcut: what is lost whole stays at −100% whatever is bought after it; start the line anew
    // from the next purchase when that happens.
    grow: ([before, after]: Step, earned: Decimal | null, base: Decimal | null) => {
      if (!earned || !base) return;
      // Crumbs are nothing: what brought as little has not grown, and more out of nothing is unknown.
      const isNothing = base.lt(CRUMBS_USD);
      if (isNothing && (levels.size === 0 || earned.abs().gte(CRUMBS_USD))) return;
      const growth = isNothing ? ONE : earned.div(base).plus(ONE);
      // More was lost than there was, with a debt: no line goes on from below nothing.
      if (growth.isNegative()) return;
      if (!levels.has(before)) {
        if (levels.size > 0) breaks.add(before);
        levels.set(before, level);
      }
      level = level.times(growth).decimalPlaces(18);
      levels.set(after, level);
    },
    at: (mark: Mark) => levels.get(mark)?.minus(ONE) ?? null,
    breaksAt: (mark: Mark) => breaks.has(mark),
  };
}

export type TradeSum = Pick<Trade, "asset" | "side" | "qty" | "priceUsd" | "at">;

/**
 * The most that was bought over what was sold at any moment of a step, for steps oldest first. By
 * its ends alone, money that went into coins and out again within it would not be seen, and what it
 * earned would look earned by the little there was before.
 */
function mostBought(trades: TradeSum[]): (step: Step) => Decimal {
  let next = 0;
  return ([before, after]) => {
    let [bought, most] = [ZERO, ZERO];
    for (
      let trade = trades[next];
      trade && trade.at <= after.snapshot.takenAt;
      trade = trades[++next]
    ) {
      // A reward cost nothing.
      if (trade.at <= before.snapshot.takenAt || trade.side === "reward" || isStable(trade.asset))
        continue;
      const usd = trade.qty.times(trade.priceUsd);
      bought = trade.side === "buy" ? bought.plus(usd) : bought.minus(usd);
      if (bought.gt(most)) most = bought;
    }
    return most;
  };
}

/** From the first price that is known. */
function priceLine(prices: (Decimal | null)[]): (Decimal | null)[] {
  const start = prices.find((price) => price?.gt(ZERO));
  return prices.map((price) => (start && price ? price.div(start).minus(ONE) : null));
}
