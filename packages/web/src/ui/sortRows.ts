export interface Sort {
  key: string;
  direction: "asc" | "desc";
}

/** An amount is text, as the API gives it; a time is a number. */
export type SortValue = number | string | null;

/**
 * Numbers and amounts by size: "9" is before "10". Words, and all that a `text` column gives as a
 * string, by the alphabet. Rows without a value (a coin with no trades has no PnL) stay last in
 * both directions.
 */
export function sortRows<Row>(
  rows: readonly Row[],
  valueOf: (row: Row) => SortValue,
  { direction, text }: { direction: Sort["direction"]; text: boolean },
): Row[] {
  const sign = direction === "asc" ? 1 : -1;
  return rows.toSorted((a, b) => {
    const x = valueOf(a);
    const y = valueOf(b);
    if (x === null || y === null) return Number(x === null) - Number(y === null);
    const bySize = text && typeof x === "string" ? Number.NaN : Number(x) - Number(y);
    return sign * (Number.isNaN(bySize) ? String(x).localeCompare(String(y)) : bySize);
  });
}
