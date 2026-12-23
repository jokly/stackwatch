import { z } from "zod";
import { Loaded } from "./history.ts";

/**
 * `GET /api/status`: how the last sync of each source went: the connected exchanges, the prices, and
 * the source of the wallets when there are any. Times are Unix milliseconds.
 */
export const Status = z.object({
  sources: z.array(
    z.object({
      /** The ID of an exchange or of the source of the wallets, or `prices`. */
      source: z.string(),
      /** As a person reads it: `Bybit`. */
      name: z.string(),
      lastOkAt: z.number().nullable(),
      /** Null once a later sync has succeeded. */
      error: z.object({ message: z.string(), at: z.number() }).nullable(),
      /** Of the trades; null for a source without them. */
      history: Loaded.nullable(),
      /** The source can tell of its API key. */
      asksKey: z.boolean(),
      /** What the source said about its API key when asked last; null while that is not known. */
      key: z
        .object({
          checkedAt: z.number(),
          /** Null: the key has no end. */
          expiresAt: z.number().nullable(),
          /** `expiring`: time to make a new one. */
          term: z.enum(["valid", "expiring", "expired"]),
          /** False: the key can do more than read. */
          readOnly: z.boolean(),
        })
        .nullable(),
    }),
  ),
});
export type Status = z.infer<typeof Status>;
