import type { Account } from "@stackwatch/core/portfolio/allocation";
import {
  amountsToEnter,
  archivedAs,
  type CalendarDay,
  type CapitalAccount,
  type CapitalAmount,
  capitalChange,
  capitalOf,
  type CapitalRecord,
  checkAccountName,
  checkDay,
  checkNewName,
  doubtsOf,
  monthly,
  snapshotOf,
  timeOf,
  type Valued,
} from "@stackwatch/core/capital/capital";
import { type Decimal, sum } from "@stackwatch/core/common/decimal";
import { depositName } from "@stackwatch/core/deposits/deposit";
import { earnedBetween, momentsOf } from "@stackwatch/core/capital/earned";
import { Refusal } from "@stackwatch/core/common/refusal";
import type { Snapshot } from "@stackwatch/core/portfolio/snapshot";
import type { TradedAssets } from "./assets.ts";
import { earnedIn } from "./earned.ts";
import type { DepositHistory, Moves, StablePayouts } from "./stables.ts";

/** Null: the account is not written down. */
type EnteredAmount = { accountId: number; usd: Decimal | null };
export type CapitalEntry = CalendarDay & { amounts: EnteredAmount[] };

/** What these use cases need from storage; `db/capital.ts` provides it. */
export type CapitalStore = {
  /** Oldest first, also the archived ones. */
  accounts(): Promise<CapitalAccount[]>;
  addAccount(name: string, now: number): Promise<void>;
  /** Changes the name and takes it out of the archive. */
  useAccount(id: number, name: string): Promise<void>;
  /** Archives it when a record has it, or else deletes it. */
  removeAccount(id: number, now: number): Promise<void>;
  /** Oldest first. */
  records(): Promise<CapitalRecord[]>;
  addRecord(record: Omit<CapitalRecord, "id">): Promise<void>;
  /** An account that is not in `amounts` keeps what it has. */
  changeRecord(
    record: Pick<CapitalRecord, "id" | "day" | "at">,
    amounts: EnteredAmount[],
  ): Promise<void>;
  /** False when there is no such record. */
  removeRecord(id: number): Promise<boolean>;
};
/** `db/snapshots.ts` */
export type SnapshotsByTime = {
  /** The last snapshot by each time; null when there was none yet. */
  lastBy(times: number[]): Promise<(Snapshot | null)[]>;
  taken(): Promise<{ first: number } | null>;
};
type Ports = {
  store: CapitalStore;
  snapshots: SnapshotsByTime;
  trades: TradedAssets;
  deposits: Pick<DepositHistory, "beginnings">;
  payouts: StablePayouts;
  transfers: Moves;
  accounts: { oldestFirst(): Promise<Account[]> };
};

export const capitalUseCases = ({
  store,
  snapshots,
  trades,
  deposits,
  payouts,
  transfers,
  accounts: places,
}: Ports) => {
  /** Each record with its snapshot and the PnL by then, oldest first. */
  async function valued(records: CapitalRecord[]): Promise<Valued[]> {
    const [taken, all, syncedTo] = await Promise.all([
      snapshots.lastBy(records.map(({ at }) => at)),
      trades.oldestFirst(),
      trades.syncedTo(),
    ]);
    const found = records.flatMap((record, i) => {
      const snapshot = taken[i];
      return snapshot ? [{ ...record, snapshot }] : [];
    });
    return momentsOf(found, all, syncedTo);
  }

  /** Throws a `Refusal`. */
  async function checked(
    { amounts, ...day }: CapitalEntry,
    old: CapitalRecord | null,
    records: CapitalRecord[],
    now: number,
  ): Promise<Pick<CapitalRecord, "day" | "at">> {
    const [accounts, taken] = await Promise.all([store.accounts(), snapshots.taken()]);
    const at = timeOf(day, old, now);
    const others = records.filter((record) => record !== old);
    checkDay(day, others, taken !== null && taken.first <= at, now);
    const isKnown = ({ accountId }: EnteredAmount) =>
      accounts.some(({ id, archived }) => id === accountId && (old !== null || !archived));
    if (!amounts.every(isKnown))
      throw new Refusal("An account was deleted in the meantime: reload the page and try again");
    return { day: day.day, at };
  }

  return {
    read: async () => {
      const [accounts, written, named] = await Promise.all([
        store.accounts(),
        store.records(),
        places.oldestFirst(),
      ]);
      const records = written.length > 0 ? await valued(written) : [];
      const spans = await earnedIn(pairs(records), { deposits, payouts, transfers });
      const placeName = (id: string) => named.find((place) => place.id === id)?.name ?? id;
      const accountName = (id: number) => accounts.find((one) => one.id === id)?.name ?? "";

      const changes = spans.map(({ before, after, untold, ...brought }) => {
        const doubts = doubtsOf(before, after, accounts);
        return {
          ...capitalChange(before, after, brought),
          doubts: {
            ...doubts,
            untold: untold.map(depositName),
            notEntered: doubts.notEntered.map(({ accountId, ...one }) => ({
              account: accountName(accountId),
              ...one,
            })),
            appeared: doubts.appeared.map(placeName),
            gone: doubts.gone.map(placeName),
          },
        };
      });

      const [first, last] = [records[0], records.at(-1)];
      const stables = changes.map(({ stablesUsd }) => stablesUsd);
      const whole =
        first && last && first !== last
          ? capitalChange(first, last, {
              ...earnedBetween(first.pnl, last.pnl, []),
              stablesUsd: stables.includes(null) ? null : sum(stables.flatMap((usd) => usd ?? [])),
            })
          : null;
      return {
        accounts: accounts.filter(({ archived }) => !archived),
        /** Oldest first. */
        records: records.map((record, i) => ({
          id: record.id,
          day: record.day,
          capitalUsd: capitalOf(record),
          snapshot: snapshotOf(record),
          amounts: amountsToEnter(record, records[i + 1], accounts),
          /** Null for the first one. */
          change: changes[i - 1] ?? null,
        })),
        /** From the first record to the last; null while there are not two. */
        total:
          whole && first && last
            ? {
                ...whole,
                since: first.day,
                savedMonthlyUsd: whole.savedUsd && monthly(whole.savedUsd, first.day, last.day),
              }
            : null,
      };
    },
    /** Throws a `Refusal`. */
    addRecord: async (entry: CapitalEntry, now: number): Promise<void> => {
      const record = await checked(entry, null, await store.records(), now);
      await store.addRecord({ ...record, amounts: entry.amounts.flatMap(written) });
    },
    /** Throws a `Refusal`; false when there is no such record. */
    changeRecord: async (id: number, entry: CapitalEntry, now: number): Promise<boolean> => {
      const records = await store.records();
      const old = records.find((record) => record.id === id);
      if (!old) return false;
      const record = await checked(entry, old, records, now);
      await store.changeRecord({ id, ...record }, entry.amounts);
      return true;
    },
    /** False when there is no such record. */
    removeRecord: (id: number): Promise<boolean> => store.removeRecord(id),
    /** Throws a `Refusal`. A deleted account of the same name comes back with its past. */
    addAccount: async (name: string, now: number): Promise<void> => {
      const accounts = await store.accounts();
      checkAccountName(name, accounts);
      const archived = archivedAs(name, accounts);
      await (archived ? store.useAccount(archived.id, name) : store.addAccount(name, now));
    },
    /** Throws a `Refusal`; false when there is no such account. Past records show the new name. */
    renameAccount: async (id: number, name: string): Promise<boolean> => {
      const [accounts, records] = await Promise.all([store.accounts(), store.records()]);
      if (!isInUse(id, accounts)) return false;
      const others = accounts.filter((account) => account.id !== id);
      checkNewName(name, others, records);
      await store.useAccount(id, name);
      return true;
    },
    /** False when there is no such account. Past records keep its amounts. */
    removeAccount: async (id: number, now: number): Promise<boolean> => {
      if (!isInUse(id, await store.accounts())) return false;
      await store.removeAccount(id, now);
      return true;
    },
  };
};
export type CapitalUseCases = ReturnType<typeof capitalUseCases>;

const isInUse = (id: number, accounts: CapitalAccount[]): boolean =>
  accounts.some((account) => account.id === id && !account.archived);

const written = ({ accountId, usd }: EnteredAmount): CapitalAmount[] =>
  usd ? [{ accountId, usd }] : [];

const pairs = <T>(all: T[]): [T, T][] =>
  all.flatMap((after, i) => {
    const before = all[i - 1];
    return before === undefined ? [] : [[before, after]];
  });
