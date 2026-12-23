import { MANUAL_TRADES_ACCOUNT } from "@stackwatch/core/trades/manualTrade";
import { and, eq, ne, notExists } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { BalanceKey, BalanceStore } from "../use-cases/balances.ts";
import type { ManualBalances } from "../use-cases/sync.ts";
import { accounts, manualBalances } from "./schema.ts";

const at = ({ accountId, asset }: BalanceKey) =>
  and(eq(manualBalances.accountId, accountId), eq(manualBalances.asset, asset));

export const d1Balances = (db: DrizzleD1Database): BalanceStore & ManualBalances => {
  return {
    list: () =>
      db
        .select({
          accountId: manualBalances.accountId,
          place: accounts.name,
          asset: manualBalances.asset,
          qty: manualBalances.qty,
          updatedAt: manualBalances.updatedAt,
        })
        .from(manualBalances)
        .innerJoin(accounts, eq(accounts.id, manualBalances.accountId))
        .orderBy(accounts.name, manualBalances.asset),
    places: () =>
      db
        .select({ accountId: accounts.id, name: accounts.name })
        .from(accounts)
        .where(and(eq(accounts.type, "manual"), ne(accounts.id, MANUAL_TRADES_ACCOUNT)))
        .orderBy(accounts.createdAt, accounts.id),
    add: async ({ accountId, name }, balance, now) => {
      await db.batch([
        db
          .insert(accounts)
          .values({ id: accountId, type: "manual", name, createdAt: now })
          // A place with nothing left in it is written anew, as it is spelled now.
          .onConflictDoUpdate({
            target: accounts.id,
            set: { name },
            setWhere: notExists(
              db.select().from(manualBalances).where(eq(manualBalances.accountId, accountId)),
            ),
          }),
        db.insert(manualBalances).values({ accountId, ...balance, updatedAt: now }),
      ]);
    },
    change: async ({ place, qty, updatedAt, ...key }) => {
      await db.batch([
        db.update(manualBalances).set({ qty, updatedAt }).where(at(key)),
        db.update(accounts).set({ name: place }).where(eq(accounts.id, key.accountId)),
      ]);
    },
    remove: async (key) => (await db.delete(manualBalances).where(at(key))).meta.changes > 0,
  };
};
