import { z } from "zod";

/**
 * A sync is several calls, each with limits of its own: `POST /api/sync` takes a snapshot, then
 * `POST /api/sync/history` takes what is new in the histories of one exchange, a call for each.
 *
 * They answer well also when a source failed: `/api/status` tells. 503: a source refused the place the
 * Worker ran in. Another call runs in another place: call again at once, this many times in all.
 */
export const SYNC_CALLS = 4;

/** `POST /api/sync`. */
export const Synced = z.object({
  /** How many exchanges are connected: `historyPath` takes 0 and on, less than this. */
  exchanges: z.number(),
});
export type Synced = z.infer<typeof Synced>;

const isFinal = (call: number) => call >= SYNC_CALLS;

/** Within `/api/`. The final call takes a snapshot anyway, what could not be read is carried over. */
export const syncPath = (call: number): string => (isFinal(call) ? "sync?final=true" : "sync");

/** The final call tells the status of the refusal. */
export const historyPath = (exchange: number, call: number): string =>
  `sync/history?exchange=${exchange}${isFinal(call) ? "&final=true" : ""}`;
