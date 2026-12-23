/** The colours of the parts of a whole: six of them, the rest is `other`. */
export type Series = 1 | 2 | 3 | 4 | 5 | 6 | "other";
export const SERIES_COUNT = 6;

export const SERIES_FILL: Record<Series, string> = {
  1: "bg-series-1",
  2: "bg-series-2",
  3: "bg-series-3",
  4: "bg-series-4",
  5: "bg-series-5",
  6: "bg-series-6",
  other: "bg-series-other",
};

/** The text on each of them. */
export const SERIES_INK: Record<Series, string> = {
  1: "text-canvas",
  2: "text-canvas",
  3: "text-canvas",
  4: "text-ink",
  5: "text-ink",
  6: "text-ink",
  other: "text-ink",
};

/**
 * Gives a colour to each key. The order must not depend on the current values (the date of the
 * first purchase, the alphabet): a colour belongs to an asset and stays when the prices move.
 */
export function assignSeries(keys: readonly string[]): (key: string) => Series {
  const slots = new Map(keys.slice(0, SERIES_COUNT).map((key, i) => [key, (i + 1) as Series]));
  return (key) => slots.get(key) ?? "other";
}
