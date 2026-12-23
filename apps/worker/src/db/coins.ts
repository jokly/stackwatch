import { eq, lt, max, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { CoinStore } from "../use-cases/coins.ts";
import { coins } from "./schema.ts";

export const d1Coins = (db: DrizzleD1Database): CoinStore => ({
  has: async (asset) =>
    (await db.select().from(coins).where(eq(coins.symbol, asset)).limit(1)).length > 0,
  renewedAt: async () => (await db.select({ at: max(coins.listedAt) }).from(coins))[0]?.at ?? null,
  // Hundreds of coins in two statements: D1 takes the list apart, not the Worker.
  replace: async (symbols, now) => {
    await db.batch([
      db
        .insert(coins)
        // "where true": without it SQLite takes the "on" of "on conflict" for a join's.
        .select(sql`select value, ${now} from json_each(${JSON.stringify(symbols)}) where true`)
        .onConflictDoUpdate({ target: coins.symbol, set: { listedAt: now } }),
      db.delete(coins).where(lt(coins.listedAt, now)),
    ]);
  },
});
