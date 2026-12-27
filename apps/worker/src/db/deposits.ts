import { isToken } from "@stackwatch/core/deposits/deposit";
import { and, asc, desc, eq, gte, lt, type SQL, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { DepositHistory } from "../use-cases/stables.ts";
import { snapshotPositions, snapshots } from "./schema.ts";
import { dayOf, lastOfDays, withoutParts } from "./snapshots.ts";

const { id, takenAt } = snapshots;
const { accountId, asset, protocol, snapshotId, type } = snapshotPositions;

export const d1Deposits = (db: DrizzleD1Database): DepositHistory => ({
  ends: async ({ from, to }) => {
    const end = (order: SQL) =>
      db
        .select({ id, takenAt, accounts: snapshots.accounts })
        .from(snapshots)
        .where(and(gte(takenAt, from), lt(takenAt, to)))
        .orderBy(order)
        .limit(1)
        .as("the_end");
    const taken = (order: SQL) => db.select().from(end(order));
    const positions = (order: SQL) =>
      db
        .select(withoutParts)
        .from(snapshotPositions)
        .where(eq(snapshotId, db.select({ id: end(order).id }).from(end(order))));
    const [[first], [last], atFirst, atLast] = await db.batch([
      taken(asc(takenAt)),
      taken(desc(takenAt)),
      positions(asc(takenAt)),
      positions(desc(takenAt)),
    ]);
    return first && last
      ? {
          first: { takenAt: first.takenAt, positions: atFirst },
          last: { takenAt: last.takenAt, accounts: last.accounts, positions: atLast },
        }
      : null;
  },
  beginnings: async (asked) => {
    if (asked.length === 0) return [];
    // One statement for all of them: to build one for each takes more CPU than the rest of it.
    const list = asked.map(({ deposit, period }) => ({
      ...period,
      accountId: deposit.accountId,
      asset: deposit.asset,
      // Not a loan or a reward of the same coin there.
      ...(isToken(deposit)
        ? { type: "wallet", protocol: null }
        : { type: "deposit", protocol: deposit.protocol }),
    }));
    const of = (field: keyof (typeof list)[number]) =>
      sql`(asked.value ->> ${sql.raw(`'${field}'`)})`;
    const isOf = sql`${accountId} = ${of("accountId")} and ${asset} = ${of("asset")}
      and ${type} = ${of("type")} and ${protocol} is ${of("protocol")}`;
    const has = sql`exists (select 1 from ${snapshotPositions} where ${snapshotId} = ${id} and ${isOf})`;
    // The day first, then the hour. No index goes by the protocol: through the snapshots one by
    // one, or the rows of the coin, a month of a new deposit would be thousands of rows.
    const day = sql`(select min(${takenAt}) as at from ${snapshots}
      where ${takenAt} in ${lastOfDays(of("from"), of("to"))} and ${has})`;
    const first = sql`(select ${id} from ${day} as day cross join ${snapshots}
      where ${takenAt} >= max(${of("from")}, ${dayOf(sql`day.at`)}) and ${takenAt} <= day.at and ${has}
      order by ${takenAt} limit 1)`;
    const found = await db
      .select({ nth: sql<number>`asked.key`, takenAt, position: withoutParts })
      .from(sql`json_each(${JSON.stringify(list)}) as asked`)
      .innerJoin(snapshots, eq(id, first))
      // The plus keeps SQLite from putting `first` here too and looking for it twice.
      .innerJoin(snapshotPositions, sql`${snapshotId} = +${id} and ${isOf}`);
    return asked.map((_, i) => {
      const row = found.find(({ nth }) => nth === i);
      return row ? { takenAt: row.takenAt, positions: [row.position] } : null;
    });
  },
});
