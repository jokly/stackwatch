import { DAY } from "./portfolio.ts";

/** What a coin costs on some days, counted from the first one of the demo: straight lines between them. */
const COINS: Record<string, [day: number, usd: number][]> = {
  BTC: [
    [0, 78_000],
    [90, 101_000],
    [230, 71_000],
    [330, 90_000],
    [425, 96_000],
  ],
  ETH: [
    [0, 2_650],
    [90, 3_600],
    [230, 2_200],
    [330, 3_000],
    [425, 3_350],
  ],
  SOL: [
    [0, 118],
    [80, 210],
    [230, 97],
    [330, 138],
    [425, 158],
  ],
  LINK: [
    [0, 18],
    [80, 25],
    [230, 11.5],
    [425, 14.5],
  ],
  DOGE: [
    [0, 0.17],
    [80, 0.3],
    [230, 0.12],
    [425, 0.15],
  ],
  // Nobody holds these here: a person who tries the forms may write them down.
  XRP: [[0, 2.1]],
  BNB: [[0, 820]],
  ADA: [[0, 0.62]],
  AVAX: [[0, 24]],
  TON: [[0, 2.8]],
  TRX: [[0, 0.29]],
  USDC: [[0, 0.9999]],
};
export const TRADED = Object.keys(COINS);

/** From -1 to 1, the same for the same text: nothing in the demo is left to chance. */
function chance(text: string): number {
  let hash = 0x811c9dc5;
  for (const letter of text) hash = Math.imul(hash ^ letter.charCodeAt(0), 0x01000193);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c6d);
  hash = Math.imul(hash ^ (hash >>> 12), 0x297a2d39);
  return ((hash ^ (hash >>> 15)) >>> 0) / 2 ** 31 - 1;
}

/** How long the swings of a price are, in days. */
const SWINGS = [32, 16, 8, 4, 2, 1, 1 / 2, 1 / 4, 1 / 8, 1 / 24];

/** A line that wanders like a market: swings of every length, the longer the wider. */
const wander = (name: string, day: number): number =>
  SWINGS.reduce((sum, length) => {
    const step = Math.floor(day / length);
    const part = day / length - step;
    const at = (n: number) => chance(`${name} ${length} ${n}`);
    return sum + Math.sqrt(length) * (at(step) * (1 - part) + at(step + 1) * part);
  }, 0);

/** Before the first of the points it is as on the first one, after the last as on the last. */
function onLine(points: [day: number, usd: number][], day: number): number {
  const from = points.findLast(([on]) => on <= day) ?? points[0];
  const to = points.find(([on]) => on > day) ?? points.at(-1);
  if (!from || !to) throw new Error("A coin of the demo has no price");
  const length = to[0] - from[0];
  return length > 0 ? from[1] + ((to[1] - from[1]) * (day - from[0])) / length : from[1];
}

/** The price at any time, also before the first day and after the last: the trades are made at it too. */
export function priceOf(asset: string, at: number, start: number): string {
  const points = COINS[asset];
  if (!points) throw new Error(`The demo has no price of ${asset}`);
  const day = (at - start) / DAY;
  const line = onLine(points, day);
  const swing = asset === "USDC" ? 0 : 0.012 * wander("market", day) + 0.008 * wander(asset, day);
  return (line * Math.exp(swing)).toFixed(line < 5 ? 5 : 2);
}
