import { STABLES } from "@stackwatch/core/assets/asset";
import type { HistoryRange } from "@stackwatch/core/charts/history";
import {
  and,
  between,
  desc,
  eq,
  getTableColumns,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { HeldAssets } from "../use-cases/assets.ts";
import type { SnapshotsByTime } from "../use-cases/capital.ts";
import type { PortfolioHistory } from "../use-cases/portfolio.ts";
import type { SnapshotStore, UncountedSnapshots } from "../use-cases/snapshots.ts";
import type { SnapshotLog } from "../use-cases/sync.ts";
import { snapshotPositions, snapshots } from "./schema.ts";

/** Without the parts: only the latest snapshot is shown with them, and to read them takes CPU. */
export const { parts: _parts, ...withoutParts } = getTableColumns(snapshotPositions);

const DAY = 24 * 3_600_000;
/** The start of the day of a time (UTC), in SQL. */
export const dayOf = (at: SQL): SQL => sql`(${at} - ${at} % ${DAY})`;
/**
 * The time of each day's last snapshot, from the last one before `to` back: every step is one look
 * into the index. Grouping by the day would read all the snapshots, and D1 counts the rows it reads.
 */
export const lastOfDays = (from: number | SQL, to: number | SQL): SQL => sql`(
  with recursive days(at) as (
    select max(${snapshots.takenAt}) from ${snapshots} where ${snapshots.takenAt} < ${to}
    union all
    select (select max(${snapshots.takenAt}) from ${snapshots}
      where ${snapshots.takenAt} < ${dayOf(sql`at`)})
    from days where at >= ${from}
  )
  select at from days where at >= ${from}
)`;

export const d1Snapshots = (
  db: DrizzleD1Database,
): SnapshotStore &
  SnapshotLog &
  HeldAssets &
  PortfolioHistory &
  SnapshotsByTime &
  UncountedSnapshots => {
  const { id, takenAt } = snapshots;
  // By the time, not the ID: of two syncs that overlap the earlier may be stored last.
  const newestFirst = [desc(takenAt), desc(id)];
  /** Without the sums and the prices of the index: only the charts read them. */
  const {
    pnl,
    kinds,
    unpriced: _,
    btcUsd: _btcUsd,
    ethUsd: _ethUsd,
    ...unsummed
  } = getTableColumns(snapshots);
  const latestRow = () =>
    db
      .select(unsummed)
      .from(snapshots)
      .orderBy(...newestFirst)
      .limit(1);
  const latestId = db
    .select({ id })
    .from(snapshots)
    .orderBy(...newestFirst)
    .limit(1);
  const addedId = sql`(select max(${id}) from ${snapshots})`;

  /** The last one by each time: one look into the index for each. */
  const idsBy = (times: number[]) => sql`(
    select (select ${id} from ${snapshots} where ${takenAt} <= asked.value
      order by ${takenAt} desc, ${id} desc limit 1)
    from json_each(${JSON.stringify(times)}) as asked
  )`;

  const total = { takenAt, totalUsd: snapshots.totalUsd, status: snapshots.status };
  /** Of a period, as `totals` takes it. */
  const inRange = ({ from, to = Number.MAX_SAFE_INTEGER, step }: HistoryRange & { to?: number }) =>
    step === "day"
      ? sql`${takenAt} in ${lastOfDays(from, to)}`
      : and(gte(takenAt, from), lt(takenAt, to));

  return {
    latestTaken: async () => (await latestRow())[0] ?? null,
    latest: async () => {
      const [[snapshot], positions] = await db.batch([
        latestRow(),
        db
          .select()
          .from(snapshotPositions)
          .where(eq(snapshotPositions.snapshotId, latestId))
          .orderBy(snapshotPositions.asset),
      ]);
      return snapshot ? { ...snapshot, positions } : null;
    },
    lastBy: async (times) => {
      const ids = idsBy(times);
      const [taken, positions] = await db.batch([
        db
          .select(unsummed)
          .from(snapshots)
          .where(sql`${id} in ${ids}`)
          .orderBy(takenAt),
        db
          .select(withoutParts)
          .from(snapshotPositions)
          .where(sql`${snapshotPositions.snapshotId} in ${ids}`)
          .orderBy(snapshotPositions.asset),
      ]);
      const held = Map.groupBy(positions, ({ snapshotId }) => snapshotId);
      const found = taken.map((one) => ({ ...one, positions: held.get(one.id) ?? [] }));
      return times.map((time) => found.findLast((one) => one.takenAt <= time) ?? null);
    },
    taken: async () => {
      // Apart, each is the end of the index; in one `select` they would read all of it.
      const [row] = await db.all<{ first: number | null; last: number | null }>(sql`
        select (select min(${takenAt}) from ${snapshots}) as first,
          (select max(${takenAt}) from ${snapshots}) as last`);
      return row && row.first !== null && row.last !== null
        ? { first: row.first, last: row.last }
        : null;
    },
    totals: async ({ limit, ...range }) => {
      const found = db.select(total).from(snapshots).where(inRange(range)).orderBy(takenAt);
      return limit === undefined ? found : found.limit(limit);
    },
    sums: (range) =>
      db
        .select({ takenAt, status: snapshots.status, pnl, kinds })
        .from(snapshots)
        .where(inRange(range))
        .orderBy(takenAt),
    countedTo: async () => {
      const [row] = await db
        .select({ at: takenAt })
        .from(snapshots)
        .where(isNotNull(pnl))
        .orderBy(desc(takenAt))
        .limit(1);
      return row?.at ?? null;
    },
    marks: async (times) => {
      const ids = idsBy(times);
      const [taken, positions] = await db.batch([
        db
          .select()
          .from(snapshots)
          .where(sql`${id} in ${ids}`)
          .orderBy(takenAt),
        db
          .select(withoutParts)
          .from(snapshotPositions)
          .where(
            and(
              sql`${snapshotPositions.snapshotId} in ${ids}`,
              inArray(snapshotPositions.asset, STABLES),
            ),
          ),
      ]);
      const held = Map.groupBy(positions, ({ snapshotId }) => snapshotId);
      return taken.map((one) => ({
        snapshot: { ...one, positions: held.get(one.id) ?? [] },
        pnl: one.pnl,
        kinds: one.kinds,
        unpriced: one.unpriced,
      }));
    },
    uncounted: async (limit, upTo) => {
      // By the index of those to count only.
      const ids = db
        .select({ id })
        .from(snapshots)
        .where(
          and(
            // As the index has it, so that it is taken.
            or(isNull(pnl), isNull(kinds)),
            upTo === null ? isNull(kinds) : or(isNull(kinds), and(isNull(pnl), lte(takenAt, upTo))),
          ),
        )
        .orderBy(takenAt)
        .limit(limit);
      const [taken, positions] = await db.batch([
        db
          .select(unsummed)
          .from(snapshots)
          .where(sql`${id} in ${ids}`)
          .orderBy(takenAt),
        db
          .select(withoutParts)
          .from(snapshotPositions)
          .where(sql`${snapshotPositions.snapshotId} in ${ids}`),
      ]);
      const held = Map.groupBy(positions, ({ snapshotId }) => snapshotId);
      return taken.map(({ id: one, ...found }) => ({
        id: one,
        snapshot: { ...found, positions: held.get(one) ?? [] },
      }));
    },
    counted: async (counted) => {
      const [first, ...rest] = counted.map(({ id: one, sums }) =>
        db.update(snapshots).set(sums).where(eq(id, one)),
      );
      if (first) await db.batch([first, ...rest]);
    },
    totalsIn: (windows) =>
      db
        .select(total)
        .from(snapshots)
        .where(or(...windows.map(({ from, to }) => between(takenAt, from, to)))),
    // One batch is one transaction: the highest ID in it is of the snapshot just added.
    add: async ({ positions, ...snapshot }) => {
      await db.batch([
        db.insert(snapshots).values(snapshot),
        ...positions.map((position) =>
          db.insert(snapshotPositions).values({ ...position, snapshotId: addedId }),
        ),
      ]);
    },
  };
};
