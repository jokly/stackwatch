import { type Decimal, decimal, sum, ZERO } from "../common/decimal.ts";

/** What is earned in less time says little of a year: the income is not told either. */
export const ENOUGH_DAYS = 7;

/** What a deposit brought over a period, or over the part of it there is data of. */
export type Yield = {
  /** Whole ones. */
  days: number;
  incomeUsd: Decimal;
  /** The money that earned, summed by the days it did: $100 for 3 days is 300. Null: not known. */
  capitalDaysUsd: Decimal | null;
};
/** `apy` is a ratio; null when there was nothing to earn on, or that is not known. */
export type Income = { usd: Decimal; apy: Decimal | null };

const ONE = decimal("1");
/** 1000% a year: above it money was put in that nobody wrote down. */
const BELIEVABLE = decimal("10");

/**
 * The average day of the period, every day of a year, each on top of the ones before. It is what
 * protocols call APY; without the compounding it would be the APR.
 */
export function incomeOf({ incomeUsd, capitalDaysUsd }: Omit<Yield, "days">): Income {
  const ofDay = capitalDaysUsd?.gt(ZERO) ? incomeUsd.div(capitalDaysUsd) : null;
  // A day cannot lose more than there was: a withdrawal nobody wrote down can look so.
  const apy = ofDay?.gt(ONE.negated())
    ? ofDay.plus(ONE).pow(365).minus(ONE).decimalPlaces(12)
    : null;
  return { usd: incomeUsd, apy: apy?.gt(BELIEVABLE) ? null : apy };
}

export const isEnough = ({ days }: Pick<Yield, "days">): boolean => days >= ENOUGH_DAYS;

/** Of all the deposits together, whatever the size of each; null when none has brought enough. */
export function totalIncome(yields: Yield[]): (Income & { days: number }) | null {
  const enough = yields.filter(isEnough);
  if (enough.length === 0) return null;
  const known = enough.filter(({ capitalDaysUsd }) => capitalDaysUsd !== null);
  const { apy } = incomeOf({
    incomeUsd: sum(known.map(({ incomeUsd }) => incomeUsd)),
    capitalDaysUsd: sum(known.flatMap(({ capitalDaysUsd }) => capitalDaysUsd ?? [])),
  });
  return {
    usd: sum(enough.map(({ incomeUsd }) => incomeUsd)),
    apy,
    days: Math.max(...enough.map(({ days }) => days)),
  };
}
