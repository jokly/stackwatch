import { z } from "zod";
import { Amount } from "./input.ts";

// Money is text with every digit, in USD.

const HOUR = 3_600_000;

/** `2026-12-31`, as the calendar of the person has it. */
const Day = z.iso.date("Enter a date");

/**
 * The last one by the time of a record. `partial`: a source did not answer. `old`: it was taken
 * more than a day before.
 */
const snapshot = { takenAt: z.number(), partial: z.boolean(), old: z.boolean() };

const change = {
  /** The capital less the one before. The other three add up to it. */
  changeUsd: z.string(),
  /** What the coins and the deposits in dollars have brought. Null, as `savedUsd`: not known. */
  coinsUsd: z.string().nullable(),
  stablesUsd: z.string().nullable(),
  /** The rest of the change: what was earned less what was spent. */
  savedUsd: z.string().nullable(),
};

/** `GET /api/capital`: crypto and the accounts a person writes down, on the days they did. */
export const Capital = z.object({
  /** The ones in use, oldest first. */
  accounts: z.array(z.object({ id: z.number(), name: z.string() })),
  /** Newest first. */
  records: z.array(
    z.object({
      id: z.number(),
      day: Day,
      /** The crypto of the snapshot and the accounts together. */
      capitalUsd: z.string(),
      snapshot: z.object(snapshot),
      /** For the form: null is not written down, which is not a zero. Also of deleted accounts. */
      amounts: z.array(
        z.object({ accountId: z.number(), name: z.string(), usd: z.string().nullable() }),
      ),
      /** Since the record before; null for the first one. */
      change: z
        .object({
          ...change,
          /** Why the parts may be wrong. With all of it empty they are not. */
          doubts: z.object({
            /** The record before, when its snapshot is `partial` or `old`; or else null. */
            before: z.object({ day: Day, ...snapshot }).nullable(),
            /** Trades up to this day are still to be loaded. */
            tradesLoading: z.boolean(),
            /** Deposits that `stablesUsd` is without: `USDT in Flexible Savings`. */
            untold: z.array(z.string()),
            /**
             * Coins with no price on one of the days: not in the capital then. `coinsUsd` is null
             * when one was bought and has a price on the other day.
             */
            unpriced: z.array(z.string()),
            /** Coins there is more or less of than the trades add up to. */
            differing: z.array(z.string()),
            /** Not written down on `day`, but on the other one: all of it looks so. */
            notEntered: z.array(
              z.object({ account: z.string(), day: Day, looks: z.enum(["saved", "spent"]) }),
            ),
            /** Places of the portfolio that came into the snapshots in between, or left them. */
            appeared: z.array(z.string()),
            gone: z.array(z.string()),
          }),
        })
        .nullable(),
    }),
  ),
  /** From the first record to the last one. Null while there are not two. */
  total: z
    .object({
      ...change,
      since: Day,
      /** Null while the records cover less than a month. */
      savedMonthlyUsd: z.string().nullable(),
    })
    .nullable(),
});
export type Capital = z.infer<typeof Capital>;

/**
 * `POST /api/capital/records`, `PUT /api/capital/records/<id>`: 204, or 422 with `Refused`.
 * `DELETE` takes a record away.
 */
export const CapitalEntry = z
  .object({
    day: Day,
    /** The midnights of this day where the person is, Unix milliseconds: the server cannot know. */
    from: z.number().int(),
    to: z.number().int(),
    /** Null: not written down. An account that is left out stays as it is. */
    amounts: z.array(z.object({ accountId: z.number().int(), usd: Amount.nullable() })).max(100),
  })
  .refine(
    ({ day, from, to }) =>
      Math.abs(from - Date.parse(day)) <= 14 * HOUR && Math.abs(to - from - 24 * HOUR) <= HOUR,
    { path: ["from"] },
  );
export type CapitalEntry = z.infer<typeof CapitalEntry>;

/**
 * `POST /api/capital/accounts`, `PUT /api/capital/accounts/<id>`: 204, or 422 with `Refused`.
 * `DELETE` takes it out of the records to come; the past ones keep it.
 */
export const CapitalAccountName = z.object({
  name: z.string().trim().min(1, "Enter a name").max(40, "Use 40 characters at most"),
});
export type CapitalAccountName = z.infer<typeof CapitalAccountName>;
