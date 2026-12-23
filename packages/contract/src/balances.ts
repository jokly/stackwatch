import { z } from "zod";
import { Amount, Coin } from "./input.ts";

/** `GET /api/balances`: what is held outside the sources, by the place and the asset. */
export const ManualBalances = z.object({
  balances: z.array(
    z.object({
      /** Of the place, for the address of a balance: `/api/balances/<accountId>/<asset>`. */
      accountId: z.string(),
      place: z.string(),
      asset: z.string(),
      qty: z.string(),
      /** Unix milliseconds. */
      updatedAt: z.number(),
    }),
  ),
});
export type ManualBalances = z.infer<typeof ManualBalances>;

/**
 * `POST /api/balances`: 204, or 422 with `Refused`. It is in the numbers from the next snapshot
 * on, as a change or a removal is.
 */
export const NewBalance = z.object({
  /** In any letters: ` okx ` is the same place as `OKX`. */
  place: z.string().trim().min(1, "Enter a place, like OKX").max(40, "Use 40 characters at most"),
  asset: Coin,
  qty: Amount,
});
export type NewBalance = z.infer<typeof NewBalance>;

/**
 * `PUT /api/balances/<accountId>/<asset>`: 204, 404 or 422. `DELETE` takes it away. A new name of
 * the place is for all its balances and past snapshots; its `accountId` stays. What is left out
 * stays as it is.
 */
export const ChangedBalance = NewBalance.pick({ place: true, qty: true }).partial();
export type ChangedBalance = z.infer<typeof ChangedBalance>;
