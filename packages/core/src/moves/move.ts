import type { Decimal } from "../common/decimal.ts";

/**
 * Where a coin came in or went out: a deposit on a chain, one from another user of the exchange, a
 * withdrawal of either kind. A move of one's own coin, not a trade: it is history only and in no
 * cost, PnL or difference with the trades.
 */
export const MOVE_KINDS = ["deposit", "internal", "withdrawal"] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];

/** `pending`: still on its way, and so is what the exchange says something unknown of. */
export const MOVE_STATES = ["done", "pending", "failed"] as const;
export type MoveState = (typeof MOVE_STATES)[number];

export const directionOf = (kind: MoveKind): "in" | "out" => (kind === "withdrawal" ? "out" : "in");

/** A deposit or a withdrawal as the exchange tells it. */
export type Move = {
  kind: MoveKind;
  /** The exchange's ID, its own in each kind: the same one is kept once, its state updated. */
  externalId: string;
  asset: string;
  qty: Decimal;
  /** As the exchange tells it, not added to `qty`: whether it is a part of it is not known. */
  feeQty: Decimal;
  /** Null for a move inside the exchange. */
  chain: string | null;
  /** The public address it came from or went to; null when not told or inside the exchange. */
  address: string | null;
  txId: string | null;
  state: MoveState;
  at: number;
};

/** A move on its way may end days later: history only, it is not behind for that long. */
const FRESH = 3 * 24 * 3_600_000;

export const isMovesComplete = (syncedTo: number | null, now: number): boolean =>
  syncedTo !== null && now - syncedTo <= FRESH;
