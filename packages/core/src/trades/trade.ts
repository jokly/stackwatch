import { type Decimal, decimal, ZERO } from "../common/decimal.ts";

/** What a coin is bought and sold for. Each counts as exactly 1 USD. */
export const QUOTES = ["USDT", "USDC"] as const;
export type Quote = (typeof QUOTES)[number];

/** `reward`: came without a purchase (Earn's interest, an airdrop): bought at zero. */
export const SIDES = ["buy", "sell", "reward"] as const;
export type Side = (typeof SIDES)[number];

/** The source of what a person wrote down, the only trades that can be deleted; of any other, its exchange. */
export const MANUAL = "manual";

export type Trade = {
  asset: string;
  side: Side;
  /** Before the fee. */
  qty: Decimal;
  priceUsd: Decimal;
  quoteAsset: Quote;
  /** Below zero when the exchange paid for the order (a maker's rebate). */
  feeQty: Decimal;
  feeAsset: string;
  feeUsd: Decimal;
  at: number;
};

/** One execution on an exchange, as it came: an order may have several. */
export type Fill = Omit<Trade, "feeUsd"> & {
  /** The exchange's ID: the same one never counts twice. */
  externalId: string;
  /** The exchange's ID of the order it belongs to. */
  orderId: string;
};
export type ImportedTrade = Fill & Pick<Trade, "feeUsd">;

/** A coin that came for nothing: its cost is zero, so all it is worth is profit. */
export const reward = ({ asset, qty, at }: Pick<Trade, "asset" | "qty" | "at">): Trade => ({
  asset,
  side: "reward",
  qty,
  priceUsd: ZERO,
  quoteAsset: "USDT",
  feeQty: ZERO,
  feeAsset: asset,
  feeUsd: ZERO,
  at,
});

/** What the trade was worth, before the fee. */
export const tradeValue = (trade: Trade): Decimal => trade.qty.times(trade.priceUsd);

const ONE = decimal("1");

/** The fee asset's price, when the fill itself tells it; null for a third coin (MNT). */
export function feePrice(fill: Fill): Decimal | null {
  if (QUOTES.some((quote) => quote === fill.feeAsset)) return ONE;
  if (fill.feeAsset === fill.asset) return fill.priceUsd;
  return fill.feeQty.isZero() ? ZERO : null;
}
