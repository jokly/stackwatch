import type { Contract } from "@stackwatch/core/assets/price";
import type { ImportedPayout, InterestFeed as LoadedFeed } from "@stackwatch/core/deposits/payout";
import type { Move } from "@stackwatch/core/moves/move";
import type { Account } from "@stackwatch/core/portfolio/allocation";
import type { Balance, Deposit } from "@stackwatch/core/portfolio/position";
import type { SourceKey } from "@stackwatch/core/sync/sourceKey";
import type { Fill } from "@stackwatch/core/trades/trade";

/**
 * One account of an exchange, only to read: a folder of `sources`. A method that is there is what the
 * exchange can do; nobody asks for more. Each throws a `SourceError`.
 */
export type Exchange = {
  /** The ID of its account and the mark of its rows, for good: `bybit`. Its Earn is `bybit-earn`. */
  id: string;
  /** As a person reads it: `Bybit`. Its Earn is `Bybit Earn`. */
  name: string;
  /** Of every wallet of the account: a coin may be there more than once. */
  balances(): Promise<Balance[]>;
  /** What is in Earn and in no balance: an account of its own, which may fail by itself. */
  earn?(): Promise<Deposit[]>;
  /** Until when the key works and whether it can only read. */
  key?(): Promise<Pick<SourceKey, "expiresAt" | "readOnly">>;
  /** Only coins bought or sold for a `Quote`. */
  trades?: History<Fill>;
  /** Deposits and withdrawals. */
  moves?: History<Move>;
  /** The interest it tells by itself, a history for each kind of deposit. */
  interest?: InterestFeed[];
  /** Of a coin with no spot price. The chains by DefiLlama's names, only the ones it knows. */
  contracts?(asset: string): Promise<Contract[]>;
};

export type InterestFeed = {
  /**
   * The kind of deposit, as `earn` or the balances have it: `Flexible Savings`. It is the key of its row
   * in `histories`: one of a kind within the exchange, and never `trades` or `moves`.
   */
  protocol: string;
  /** The deposit is in Earn, not among the balances. */
  earn: boolean;
  /** Paid each day, with what it was paid on: the days tell an APY. */
  daily: boolean;
  history: History<ImportedPayout>;
};

/** The exchange goes through its history itself, from the oldest, a step a call. */
export type History<Row> = (cursor: string | null, now: number) => Promise<Page<Row>>;

export type Page<Row> = {
  rows: Row[];
  /**
   * All the exchange needs to go on, kept as it is and given back. One it cannot read is to be taken as
   * none: a row that comes again is not added twice.
   */
  cursor: string;
  /** Nothing older than this is missing. Null while the exchange cannot tell. */
  syncedTo: number | null;
  /** There is more to ask for now. */
  more: boolean;
  /** How many the exchange gave, when some of them are of no use here and not in `rows`: a call has a limit. */
  read?: number;
  /** Rows that could not be read: they are left out, and the status says so. */
  skipped?: number;
};

export const earnAccount = (exchange: Pick<Exchange, "id">): string => `${exchange.id}-earn`;

export const accountsOf = (exchange: Exchange): Account[] => [
  { id: exchange.id, name: exchange.name },
  ...(exchange.earn ? [{ id: earnAccount(exchange), name: `${exchange.name} Earn` }] : []),
];

export const feedsOf = (exchange: Exchange): Omit<LoadedFeed, "syncedTo">[] =>
  (exchange.interest ?? []).map(({ protocol, earn, daily }) => ({
    accountId: earn ? earnAccount(exchange) : exchange.id,
    protocol,
    daily,
  }));
