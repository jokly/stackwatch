import { z } from "zod";

/** A number as a person types it, above or at zero. The exact text goes to the server. */
export const Amount = z
  .string()
  .trim()
  .regex(/^\d{1,15}(\.\d{1,18})?$/, "Enter a number, like 0.0184");

/** `btc` is BTC. */
export const Coin = z.string().trim().toUpperCase().min(1, "Enter a coin, like BTC").max(20);

/** HTTP 422: the rules refuse what was asked for. Both texts are for the user. */
export const Refused = z.object({
  error: z.string(),
  /** What is wrong with each value, by its name in the request. Empty: it is not about a value. */
  fields: z.record(z.string(), z.string()),
});
export type Refused = z.infer<typeof Refused>;
