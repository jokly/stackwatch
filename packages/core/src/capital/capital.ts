import { unpricedAssets } from "../portfolio/allocation.ts";
import { type Decimal, decimal, sum, ZERO } from "../common/decimal.ts";
import { type CoinDoubts, coinDoubts, type Earned, type Moment } from "./earned.ts";
import { refuseFaults } from "../common/refusal.ts";
import { type Snapshot, tellsOf } from "../portfolio/snapshot.ts";
import type { TimeWindow } from "../trades/tradeHistory.ts";

const DAY = 24 * 3_600_000;

/** Where a person keeps dollars besides crypto: a bank, cash. `archived`: only in past records. */
export type CapitalAccount = { id: number; name: string; archived: boolean };
/** An account that is not here was not written down, which is not a zero. */
export type CapitalAmount = { accountId: number; usd: Decimal };
export type CapitalRecord = {
  id: number;
  /** `2026-12-31`, as the person's calendar has it. */
  day: string;
  /** The amounts are of this time, and so is the snapshot that goes with them. */
  at: number;
  amounts: CapitalAmount[];
};

/** A day as a person names it, with its midnights: theirs, not UTC's. */
export type CalendarDay = TimeWindow & { day: string };

/**
 * What time the amounts are of: now for today, also when today's record is saved again; the end of
 * a day that is over. A record made during its day keeps that time afterwards: money moved later
 * that day would be in both the amounts and the snapshot.
 */
export function timeOf({ day, to }: CalendarDay, old: CapitalRecord | null, now: number): number {
  if (to > now) return now;
  return old?.day === day ? old.at : to - 1;
}

/** Throws a `Refusal`. `others`: all the records but this one. `covered`: there is a snapshot for it. */
export function checkDay(
  { day, from }: CalendarDay,
  others: Pick<CapitalRecord, "day">[],
  covered: boolean,
  now: number,
): void {
  refuseFaults({
    day:
      from > now
        ? "This day has not come yet"
        : others.some((other) => other.day === day)
          ? "There is a record of this day already: change that one"
          : covered
            ? null
            : "There was no snapshot of your crypto yet: choose a later day",
  });
}

const isSameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Throws a `Refusal` when another account in use has this name. */
export function checkAccountName(name: string, others: CapitalAccount[]): void {
  const taken = others.some((other) => !other.archived && isSameName(other.name, name));
  refuseFaults({ name: taken ? "There is an account with this name already" : null });
}

/** Throws a `Refusal` also for the name of a deleted one that a record has: it would have two of it. */
export function checkNewName(
  name: string,
  others: CapitalAccount[],
  records: CapitalRecord[],
): void {
  checkAccountName(name, others);
  const isWritten = ({ id }: CapitalAccount) =>
    records.some(({ amounts }) => amounts.some(({ accountId }) => accountId === id));
  refuseFaults({
    name: archivedAs(name, others.filter(isWritten))
      ? "A deleted account has this name in past records: choose another one, or add an account with this name to bring it back"
      : null,
  });
}

/** One that was deleted and is in past records: an account of the same name is this one again. */
export const archivedAs = (name: string, accounts: CapitalAccount[]): CapitalAccount | undefined =>
  accounts.find((account) => account.archived && isSameName(account.name, name));

/** A record with what the portfolio was then. */
export type Valued = CapitalRecord & Moment;

export const capitalOf = ({ snapshot, amounts }: Valued): Decimal =>
  sum([snapshot.totalUsd, ...amounts.map(({ usd }) => usd)]);

/** The snapshot a record goes by, and what is wrong with it. */
export type SnapshotUsed = {
  takenAt: number;
  /** A source did not answer. */
  partial: boolean;
  /** Taken more than a day before the record: the crypto is of another day. */
  old: boolean;
};
export const snapshotOf = ({ at, snapshot: { takenAt, status } }: Valued): SnapshotUsed => ({
  takenAt,
  partial: status === "partial",
  old: at - takenAt > DAY,
});

/** Null for what is not known: the rest of the change cannot be told without it either. */
export type CapitalChange = Pick<Earned, "coinsUsd" | "stablesUsd"> & {
  changeUsd: Decimal;
  /** What neither the coins nor the deposits have brought: the earnings less the spendings. */
  savedUsd: Decimal | null;
};

export function capitalChange(
  before: Valued,
  after: Valued,
  { coinsUsd, stablesUsd }: Pick<Earned, "coinsUsd" | "stablesUsd">,
): CapitalChange {
  const changeUsd = capitalOf(after).minus(capitalOf(before));
  const savedUsd = coinsUsd && stablesUsd && changeUsd.minus(coinsUsd).minus(stablesUsd);
  return { changeUsd, coinsUsd, stablesUsd, savedUsd };
}

/** Why the parts of a change may be wrong. Empty lists: they are not. */
export type Doubts = CoinDoubts & {
  /** The record before, when its snapshot is wrong: what that one missed is counted in this change. */
  before: ({ day: string } & SnapshotUsed) | null;
  /** Also coins that were not bought, when they have no price at one end only. */
  unpriced: string[];
  /** Accounts written down only in one of the two records, and the day of the other one. */
  notEntered: { accountId: number; day: string; looks: "saved" | "spent" }[];
  /** Accounts of the portfolio that only one of the snapshots tells of, by ID. */
  appeared: string[];
  gone: string[];
};

export function doubtsOf(before: Valued, after: Valued, accounts: CapitalAccount[]): Doubts {
  const ofCoins = coinDoubts(before, after);
  const inUse = (id: number) => accounts.some((one) => one.id === id && !one.archived);
  const start = snapshotOf(before);
  // With one snapshot for both, no crypto is in the change.
  const isWrong = (start.partial || start.old) && start.takenAt !== after.snapshot.takenAt;
  return {
    before: isWrong ? { day: before.day, ...start } : null,
    ...ofCoins,
    unpriced: distinct([
      ...ofCoins.unpriced,
      ...unpricedOnlyIn(before, after),
      ...unpricedOnlyIn(after, before),
    ]),
    notEntered: [
      ...onlyIn(after, before).map((accountId) => ({
        accountId,
        day: before.day,
        looks: "saved" as const,
      })),
      // Of a deleted one it was said when it was deleted.
      ...onlyIn(before, after)
        .filter(inUse)
        .map((accountId) => ({ accountId, day: after.day, looks: "spent" as const })),
    ],
    appeared: toldOnlyBy(after.snapshot, before.snapshot),
    gone: toldOnlyBy(before.snapshot, after.snapshot),
  };
}

const distinct = (names: string[]): string[] => [...new Set(names)];

const onlyIn = (one: CapitalRecord, other: CapitalRecord): number[] =>
  one.amounts
    .map(({ accountId }) => accountId)
    .filter((id) => !other.amounts.some(({ accountId }) => accountId === id));

/** What was paid for it, or got for it, looks spent or saved. One without a price at both ends is dust. */
function unpricedOnlyIn(one: Valued, other: Valued): string[] {
  const there = unpricedAssets(other.snapshot);
  return unpricedAssets(one.snapshot).filter((asset) => !there.includes(asset));
}

/** With something in them: an empty one changes nothing. */
const toldOnlyBy = (one: Snapshot, other: Snapshot): string[] =>
  distinct(one.positions.map(({ accountId }) => accountId)).filter((id) => !tellsOf(other, id));

/**
 * The accounts to write down for a record, null where nothing is: those in use, those in it, and a
 * deleted one that is in the record after it, where it looks saved until it is entered here too.
 */
export function amountsToEnter(
  record: CapitalRecord,
  next: CapitalRecord | undefined,
  accounts: CapitalAccount[],
): { account: CapitalAccount; usd: Decimal | null }[] {
  const of = (id: number, one: CapitalRecord | undefined) =>
    one?.amounts.find(({ accountId }) => accountId === id);
  return accounts
    .filter((one) => !one.archived || of(one.id, record) || of(one.id, next))
    .map((account) => ({ account, usd: of(account.id, record)?.usd ?? null }));
}

/** The shortest month: from the 31st of January to the 28th of February is one. */
const MONTH = 28 * DAY;

/** Null while the records cover less than a month. From one end of a month to the next is exactly 1. */
export function monthly(usd: Decimal, first: string, last: string): Decimal | null {
  if (Date.parse(last) - Date.parse(first) < MONTH) return null;
  const months = monthsTo(last).minus(monthsTo(first));
  return usd.div(months.lt(ONE) ? ONE : months);
}

const ONE = decimal("1");
/** Months by this day, whole ones and a part of the one that goes on. */
function monthsTo(day: string): Decimal {
  const [year = 0, month = 0, date = 0] = day.split("-").map(Number);
  const length = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return ZERO.plus(date)
    .div(length)
    .plus(year * 12 + month);
}
