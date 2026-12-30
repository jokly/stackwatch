import { BigNumber } from "bignumber.js";

const Exact = BigNumber.clone({
  DECIMAL_PLACES: 18,
  ROUNDING_MODE: BigNumber.ROUND_HALF_UP,
  // As text, also in JSON: 0.0000000001, never 1e-10.
  EXPONENTIAL_AT: 1e9,
  // Digits of a power: without a limit a ratio to the 365th has thousands of them.
  POW_PRECISION: 30,
});
/** BigNumber itself also takes NaN, Infinity, 0x10 and 1_000. */
const PLAIN = /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i;

/** Money and quantities: never a JS number. Division keeps 18 digits after the point. */
export type Decimal = BigNumber;

export function decimal(text: string): Decimal {
  if (!PLAIN.test(text)) throw new Error(`Not a decimal number: ${text}`);
  return new Exact(text);
}
export const ZERO = decimal("0");

export const sum = (numbers: Decimal[]): Decimal =>
  numbers.reduce((total, number) => total.plus(number), ZERO);

const CLOSE = decimal("0.05");
/** Whether `one` is within 5% of `other`: a fee or the market makes such a difference, no more. */
export const isClose = (one: Decimal, other: Decimal): boolean =>
  one.minus(other).abs().lte(other.abs().times(CLOSE));
