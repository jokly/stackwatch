import { z } from "zod";
import { Amount } from "./input.ts";

const Direction = z.enum(["in", "out"]);

/**
 * `GET /api/transfers`: what was put into the deposits and taken out, newest first, as a person
 * wrote it down or as found in a wallet's history.
 */
export const Transfers = z.object({
  transfers: z.array(
    z.object({
      id: z.number(),
      account: z.string(),
      protocol: z.string(),
      asset: z.string(),
      direction: Direction,
      qty: z.string(),
      /** The coin of the quantity: USDS for sUSDS, `USD` for one found of sUSDS. */
      paidIn: z.string(),
      /** Unix milliseconds. */
      at: z.number(),
      /** Of the transaction it was found in; null for a person's own record. */
      url: z.string().nullable(),
      /** False: found, and the person does not count it. */
      counted: z.boolean(),
    }),
  ),
  /** What looks like a transfer in a wallet's history, but of no deposit or amount known. */
  unmatched: z.array(
    z.object({ id: z.number(), account: z.string(), url: z.string(), at: z.number() }),
  ),
});
export type Transfers = z.infer<typeof Transfers>;

/** `POST /api/transfers`: 204, or 422 with `Refused`. */
export const NewTransfer = z.object({
  /** One of `GET /api/stables` with `byHand`. */
  deposit: z.object({ accountId: z.string(), protocol: z.string(), asset: z.string() }),
  direction: Direction,
  qty: Amount,
  at: z.number("Enter a date and time").int(),
});
export type NewTransfer = z.infer<typeof NewTransfer>;

// `DELETE /api/transfers/<id>`: 204, or 404 also for a found one.

/** `PUT /api/transfers/<id>/counted`, of a found one: 204 or 404. */
export const Counted = z.object({ counted: z.boolean() });

// `DELETE /api/transfers/unmatched/<id>`: it is seen. 204 or 404.
