import { z } from "zod";
import { PositionParts } from "./assets.ts";
import { BarUnit, barDay, HistoryPeriod } from "./portfolio.ts";

// Money, quantities and ratios are text with every digit. A ratio of 0.0412 is 4.12%.

/** What `GET /api/stables` takes in its address. */
export const StablesQuery = z.object({ period: HistoryPeriod });

const income = {
  usd: z.string(),
  /** Null when it cannot be told. */
  apy: z.string().nullable(),
};

/** `GET /api/stables`: the dollars and what the deposits have earned over a period up to now. */
export const Stables = z.object({
  /** Null before the first snapshot. */
  stables: z
    .object({
      /** Less what is owed. */
      totalUsd: z.string(),
      /** In the deposits below; `idleUsd` is the rest, it earns nothing. */
      depositsUsd: z.string(),
      idleUsd: z.string(),
      /**
       * Of the deposits that have one; null when none has. `days`: the longest of them, which
       * began at `since` (Unix milliseconds, by whole days). Of "All" it is the income of all the
       * data there is, which "Overview" shows apart from the PnL: it is known for less time.
       */
      income: z.object({ ...income, days: z.number(), since: z.number() }).nullable(),
      /** The largest first. */
      deposits: z.array(
        z.object({
          accountId: z.string(),
          account: z.string(),
          protocol: z.string(),
          asset: z.string(),
          /** Zero, as the value, for one that was closed within the period. */
          qty: z.string(),
          /** Null when no source tells the price. */
          valueUsd: z.string().nullable(),
          /** Carried over from an earlier snapshot. */
          stale: z.boolean(),
          /** Null also for a closed one. */
          parts: PositionParts,
          /** Of the period, those there is data of; null while the history of interest loads, or without a price. */
          days: z.number().nullable(),
          /** Over `days`; null when they are less than a week. */
          income: z.object(income).nullable(),
          /** The coin that is put in: USDS for sUSDS. */
          paidIn: z.string(),
          /** What is put in and taken out is written down by hand: `/api/transfers`. */
          byHand: z.boolean(),
        }),
      ),
    })
    .nullable(),
});
export type Stables = z.infer<typeof Stables>;

/**
 * `GET /api/stables/income?period=`: what the deposits in dollars brought each day of 1W and 1M,
 * each week of 3M, each month of 1Y and All, oldest first, the last one up to now. Unlike `income`
 * of `GET /api/stables`, a bar of under 7 days tells too, and a protocol may have lost a little.
 * Null before the first snapshot.
 */
export const StableIncome = z.object({
  income: z
    .object({
      unit: BarUnit,
      bars: z.array(
        z.object({
          day: barDay,
          /** Both parts; null when no two snapshots are in it, or no deposit can be told. */
          usd: z.string().nullable(),
          /** The interest exchanges paid. */
          paidUsd: z.string(),
          /** How much the other deposits grew. */
          grownUsd: z.string(),
        }),
      ),
      /** Deposits some bar is without: `USDT in Flexible Savings`. */
      untold: z.array(z.string()),
    })
    .nullable(),
});
export type StableIncome = z.infer<typeof StableIncome>;
