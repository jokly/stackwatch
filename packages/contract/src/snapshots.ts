import { z } from "zod";

/** `GET /api/snapshots/latest`: how fresh the numbers are. */
export const LatestSnapshot = z.object({
  /** Null before the first one. */
  snapshot: z
    .object({
      /** Unix milliseconds. */
      takenAt: z.number(),
      /** `partial`: a source did not answer, its values are from an earlier snapshot. */
      status: z.enum(["ok", "partial"]),
    })
    .nullable(),
});
export type LatestSnapshot = z.infer<typeof LatestSnapshot>;

/** `POST /api/snapshots/count`: the sums of the charts of some snapshots are counted; `more`: call again. */
export const Counted = z.object({ more: z.boolean() });
export type Counted = z.infer<typeof Counted>;
