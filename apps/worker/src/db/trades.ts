import { STABLES } from "@stackwatch/core/assets/asset";
import { decimal } from "@stackwatch/core/common/decimal";
import { MANUAL_TRADES_ACCOUNT } from "@stackwatch/core/trades/manualTrade";
import { withInterest } from "@stackwatch/core/deposits/payout";
import { MANUAL } from "@stackwatch/core/trades/trade";
import type { TimeWindow } from "@stackwatch/core/trades/tradeHistory";
import {
  and,
  desc,
  eq,
  getTableColumns,
  gt,
  gte,
  lt,
  lte,
  max,
  min,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { type ImportedTrades, TRADES } from "../use-cases/history.ts";
import type { TradeSums } from "../use-cases/portfolio.ts";
import type { TradePage, TradeStore } from "../use-cases/trades.ts";
import { moved } from "./histories.ts";
import { accounts, payouts, trades } from "./schema.ts";

export const d1Trades = (
  db: DrizzleD1Database,
): Omit<TradeStore, "syncedTo"> & TradeSums & ImportedTrades => {
  const lastAt = max(trades.at);
  const firstId = min(trades.id);
  /** The orders of a filter, by `coalesce` of the order: each with its time, first ID and fees. */
  const ordersOf = ({ asset, side, before, from, to }: TradePage & TimeWindow) =>
    db
      .select({
        source: trades.source,
        orderId: trades.orderId,
        at: sql<number>`${lastAt}`.as("last_at"),
        id: sql<number>`${firstId}`.as("first_id"),
        feeUsd: sql<number>`total(${trades.feeUsd})`.as("fee_usd"),
      })
      .from(trades)
      .where(
        and(
          asset === undefined ? undefined : eq(trades.asset, asset),
          side === undefined ? undefined : eq(trades.side, side),
        ),
      )
      // A manual trade is an order of its own. A number is never equal to a text here. Two exchanges
      // may give an order the same ID.
      .groupBy(trades.source, sql`coalesce(${trades.orderId}, ${trades.id})`)
      .having(
        // Of the whole order, not in `where`: it would leave a part of the executions out.
        and(
          gte(lastAt, from),
          lt(lastAt, to),
          before && or(lt(lastAt, before.at), and(eq(lastAt, before.at), lt(firstId, before.id))),
        ),
      )
      .$dynamic();

  return {
    oldestFirst: async (asset) => {
      const [traded, paid] = await db.batch([
        db
          .select()
          .from(trades)
          .where(asset === undefined ? undefined : eq(trades.asset, asset))
          .orderBy(trades.at, trades.id),
        db
          .select({ asset: payouts.asset, qty: payouts.qty, at: payouts.at })
          .from(payouts)
          .where(
            and(
              notInArray(payouts.asset, STABLES),
              asset === undefined ? undefined : eq(payouts.asset, asset),
            ),
          ),
      ]);
      return withInterest(traded, paid);
    },
    between: ({ from, to }) =>
      db
        .select({
          asset: trades.asset,
          side: trades.side,
          qty: trades.qty,
          priceUsd: trades.priceUsd,
          at: trades.at,
        })
        .from(trades)
        .where(and(gt(trades.at, from), lte(trades.at, to)))
        .orderBy(trades.at, trades.id),
    latest: ({ limit, ...filter }) => {
      const orders = ordersOf(filter)
        .orderBy(desc(lastAt), desc(firstId))
        .limit(limit)
        .as("orders");
      return db
        .select(getTableColumns(trades))
        .from(orders)
        .innerJoin(
          trades,
          or(
            eq(trades.id, orders.id),
            and(eq(trades.orderId, orders.orderId), eq(trades.source, orders.source)),
          ),
        )
        .orderBy(desc(orders.at), desc(orders.id));
    },
    feesUsd: async (filter) => {
      const orders = ordersOf(filter).as("orders");
      // shortcut: SQLite sums text as floating point, exact to about 1e-8 of a dollar; store the
      // fees in whole units when a sum has to be exact to every digit.
      const [row] = await db
        .select({ usd: sql<string>`printf('%.8f', total(${orders.feeUsd}))` })
        .from(orders);
      return decimal(row?.usd ?? "0");
    },
    assets: async () => {
      const rows = await db
        .selectDistinct({ asset: trades.asset })
        .from(trades)
        .orderBy(trades.asset);
      return rows.map((row) => row.asset);
    },
    find: async (id) => (await db.select().from(trades).where(eq(trades.id, id)))[0] ?? null,
    addManual: async (trade, now) => {
      const account = { id: MANUAL_TRADES_ACCOUNT, name: "Manual trades", createdAt: now };
      await db.batch([
        // With the first trade.
        db
          .insert(accounts)
          .values({ ...account, type: "manual" })
          .onConflictDoNothing(),
        db.insert(trades).values({ ...trade, accountId: account.id, source: MANUAL }),
      ]);
    },
    removeManual: async (id) => {
      await db.delete(trades).where(and(eq(trades.id, id), eq(trades.source, MANUAL)));
    },
    add: async (exchange, imported, loaded) => {
      await db.batch([
        moved(db, { exchange, history: TRADES }, loaded),
        ...imported.map((trade) =>
          db
            .insert(trades)
            .values({ ...trade, accountId: exchange, source: exchange })
            .onConflictDoNothing({ target: [trades.source, trades.externalId] }),
        ),
      ]);
    },
  };
};
