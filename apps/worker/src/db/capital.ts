import { and, eq, isNull, notExists, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { CapitalStore } from "../use-cases/capital.ts";
import {
  capitalAccounts as accounts,
  capitalAmounts as amounts,
  capitalRecords as records,
} from "./schema.ts";

export const d1Capital = (db: DrizzleD1Database): CapitalStore => ({
  accounts: async () => {
    const rows = await db.select().from(accounts).orderBy(accounts.id);
    return rows.map(({ id, name, archivedAt }) => ({ id, name, archived: archivedAt !== null }));
  },
  addAccount: async (name, now) => {
    await db.insert(accounts).values({ name, createdAt: now });
  },
  useAccount: async (id, name) => {
    await db.update(accounts).set({ name, archivedAt: null }).where(eq(accounts.id, id));
  },
  removeAccount: async (id, now) => {
    const inRecords = db.select().from(amounts).where(eq(amounts.accountId, id));
    await db.batch([
      db.delete(accounts).where(and(eq(accounts.id, id), notExists(inRecords))),
      db
        .update(accounts)
        .set({ archivedAt: now })
        .where(and(eq(accounts.id, id), isNull(accounts.archivedAt))),
    ]);
  },
  records: async () => {
    const [days, written] = await db.batch([
      db.select().from(records).orderBy(records.at),
      db.select().from(amounts),
    ]);
    const byRecord = Map.groupBy(written, ({ recordId }) => recordId);
    return days.map((record) => ({ ...record, amounts: byRecord.get(record.id) ?? [] }));
  },
  addRecord: async ({ amounts: entered, ...record }) => {
    const added = db.select({ id: records.id }).from(records).where(eq(records.day, record.day));
    await db.batch([
      db.insert(records).values(record),
      ...entered.map((amount) =>
        db.insert(amounts).values({ ...amount, recordId: sql`(${added})` }),
      ),
    ]);
  },
  changeRecord: async ({ id, ...record }, entered) => {
    await db.batch([
      db.update(records).set(record).where(eq(records.id, id)),
      ...entered.map(({ accountId, usd }) =>
        usd === null
          ? db
              .delete(amounts)
              .where(and(eq(amounts.recordId, id), eq(amounts.accountId, accountId)))
          : db
              .insert(amounts)
              .values({ recordId: id, accountId, usd })
              .onConflictDoUpdate({
                target: [amounts.recordId, amounts.accountId],
                set: { usd },
              }),
      ),
    ]);
  },
  removeRecord: async (id) => {
    const [, removed] = await db.batch([
      db.delete(amounts).where(eq(amounts.recordId, id)),
      db.delete(records).where(eq(records.id, id)),
    ]);
    return removed.meta.changes > 0;
  },
});
