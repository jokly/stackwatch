import { z } from "zod";

/** How far a history of the exchanges is loaded. */
export const Loaded = z.object({
  complete: z.boolean(),
  /** Nothing older than this is missing, Unix milliseconds; null while that is not known. */
  syncedTo: z.number().nullable(),
});
export type Loaded = z.infer<typeof Loaded>;
