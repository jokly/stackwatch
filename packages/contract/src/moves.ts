import { z } from "zod";
import { Loaded } from "./history.ts";

// Quantities are text with every digit; times are Unix milliseconds.

/** What `GET /api/moves` takes in its address. */
export const MovesQuery = z.object({
  asset: z.string().min(1).optional(),
  /** `next` of the page before: the moves older than its last one. */
  before: z
    .string()
    .regex(/^\d+-\d+$/)
    .optional(),
});
export type MovesQuery = z.infer<typeof MovesQuery>;

/**
 * `GET /api/moves`: deposits to the exchanges and withdrawals from them, 100 a page, newest first. History
 * only: they are in no average price, PnL or difference with the trades.
 */
export const Moves = z.object({
  moves: z.array(
    z.object({
      id: z.number(),
      /** Its name: `Bybit`. */
      exchange: z.string(),
      /** `internal`: from another user of the exchange. */
      kind: z.enum(["deposit", "internal", "withdrawal"]),
      direction: z.enum(["in", "out"]),
      state: z.enum(["done", "pending", "failed"]),
      at: z.number(),
      asset: z.string(),
      qty: z.string(),
      /** As the exchange tells it: whether it is a part of `qty` is not known. */
      feeQty: z.string(),
      /** Null inside the exchange. */
      chain: z.string().nullable(),
      address: z.string().nullable(),
      /** The connected wallet the address is of. */
      wallet: z.string().nullable(),
      txId: z.string().nullable(),
    }),
  ),
  /** For `before`, to get the older ones; null on the last page. */
  next: z.string().nullable(),
  history: Loaded,
});
export type Moves = z.infer<typeof Moves>;
