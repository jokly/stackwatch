import { type Decimal, sum, ZERO } from "../common/decimal.ts";
import { type Position, type Prices, TELLS_PRICE } from "./position.ts";

/** `partial`: a source did not answer, its positions or prices are carried over. */
export const SNAPSHOT_STATUSES = ["ok", "partial"] as const;

/** `stale`: its source did not answer, and what it had before is repeated. */
export type SnapshotAccount = { accountId: string; stale: boolean };

/** The whole portfolio at one time. */
export type Snapshot = {
  takenAt: number;
  status: (typeof SNAPSHOT_STATUSES)[number];
  totalUsd: Decimal;
  positions: Position[];
  /**
   * The accounts it tells of, also the ones with nothing in them. One that has never answered is
   * not here. Null in the snapshots taken before this was written down.
   */
  accounts: SnapshotAccount[] | null;
  /**
   * Every exchange connected then has answered, its Earn too. Without one of them no coin can be
   * compared with the trades: it may have moved there.
   */
  exchangesRead: boolean;
};

/** A snapshot without what it is made of: a point of the history. */
export type SnapshotTotal = Omit<Snapshot, "positions" | "accounts" | "exchangesRead">;

/** What the portfolio is compared with, at the time of a snapshot. Null: nobody told the price. */
export type IndexPrices = { btcUsd: Decimal | null; ethUsd: Decimal | null };

/**
 * As an exchange itself values the coin it holds, the first of `accountIds` to tell; null when none
 * did, or has too little of it.
 */
export const exchangePrice = (
  { positions }: Snapshot,
  accountIds: string[],
  asset: string,
): Decimal | null =>
  accountIds
    .map((accountId) =>
      positions.find(
        (one) =>
          one.accountId === accountId &&
          one.asset === asset &&
          !one.stale &&
          one.valueUsd?.abs().gte(TELLS_PRICE),
      ),
    )
    .find((one) => one !== undefined)?.priceUsd ?? null;

/**
 * Whether it is known what the account had then, be it nothing. An old snapshot knows only of the
 * accounts that had something.
 */
export const tellsOf = (
  { accounts, positions }: Pick<Snapshot, "accounts" | "positions">,
  accountId: string,
): boolean => (accounts ?? positions).some((one) => one.accountId === accountId);

/** What an account has now. Null: its source did not answer. */
export type Reading = {
  accountId: string;
  positions: Position[] | null;
  /** The first snapshot may be without it: partial, not the whole portfolio. */
  optional?: boolean;
  /** Of an exchange, whose coins the trades are compared with. */
  exchange?: boolean;
};

/**
 * An account that could not be read keeps its positions from the snapshot before: the value does
 * not fall for an hour. Null when there is nothing to carry over: a first snapshot without a source
 * would pass for the whole portfolio, and one with nothing read or nothing priced for an empty one.
 */
export function takeSnapshot(
  readings: Reading[],
  previous: Snapshot | null,
  takenAt: number,
): Snapshot | null {
  const isUnknown = ({ positions }: Reading) =>
    positions === null ||
    (positions.length > 0 && positions.every((one) => one.stale && one.valueUsd === null));
  if (!previous && readings.every(isUnknown)) return null;
  if (!previous && readings.some(({ positions, optional }) => positions === null && !optional))
    return null;

  const carried = (accountId: string) =>
    (previous?.positions ?? [])
      .filter((position) => position.accountId === accountId)
      .map((position) => ({ ...position, stale: true }));
  const positions = readings.flatMap((reading) => reading.positions ?? carried(reading.accountId));
  return {
    takenAt,
    status:
      readings.some((reading) => reading.positions === null) || positions.some((p) => p.stale)
        ? "partial"
        : "ok",
    totalUsd: sum(positions.flatMap(({ valueUsd }) => valueUsd ?? [])),
    positions,
    accounts: readings.flatMap((reading) => {
      const stale = reading.positions === null;
      return stale && !(previous && tellsOf(previous, reading.accountId))
        ? []
        : { accountId: reading.accountId, stale };
    }),
    exchangesRead: readings.every(({ exchange, positions: had }) => !exchange || had !== null),
  };
}

/** Null when more is owed than held: there is no whole to take a part of. */
export const shareOf = (valueUsd: Decimal, { totalUsd }: SnapshotTotal): Decimal | null =>
  totalUsd.gt(ZERO) ? valueUsd.div(totalUsd) : null;

/** A coin may have been in several accounts: the largest position tells its price best. */
export function pricesOf(snapshot: Snapshot | null): Prices {
  return (asset) => {
    const priced = (snapshot?.positions ?? []).filter(
      (position) => position.asset === asset && position.valueUsd !== null,
    );
    const size = ({ valueUsd }: (typeof priced)[number]) => valueUsd?.abs() ?? ZERO;
    return priced.toSorted((a, b) => size(b).comparedTo(size(a)) ?? 0).at(0)?.priceUsd ?? null;
  };
}
