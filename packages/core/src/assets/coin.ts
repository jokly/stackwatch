const DAY = 24 * 3_600_000;

/**
 * Whether Bybit's spot trades a coin for USDT: a manual record can be only of what has a price
 * there, or a sale of what was bought. `unknown`: the list of its coins has not come yet.
 */
export type Listing = "listed" | "unlisted" | "unknown";

/** Why there can be no manual record of the asset; null when there can. */
export function unpriced(asset: string, listing: Listing): string | null {
  if (asset === "USDT" || listing === "listed") return null;
  return listing === "unknown"
    ? "The list of coins has not come from Bybit yet: take a snapshot first"
    : `Bybit does not trade ${asset} for USDT, so it has no price here`;
}

/** Coins are listed and delisted seldom: the list is asked for once a day. */
export const isListOld = (renewedAt: number | null, now: number): boolean =>
  renewedAt === null || now - renewedAt >= DAY;
