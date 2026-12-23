import type { InterestFeed } from "@stackwatch/core/deposits/payout";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { HistoryStore, Loaded } from "../use-cases/history.ts";
import { accounts, histories } from "./schema.ts";

type Of = { exchange: string; history: string };

/** In one batch with the rows it brought: a step is done only together with them. */
export const moved = (db: DrizzleD1Database, of: Of, { cursor, syncedTo }: Loaded) =>
  db
    .insert(histories)
    .values({ ...of, cursor, syncedTo })
    .onConflictDoUpdate({
      target: [histories.exchange, histories.history],
      set: { cursor, syncedTo, busySince: null },
    });

/** The feeds of interest, also of the exchanges that are not connected any more. */
export const feedRows = (db: DrizzleD1Database) =>
  db
    .select({
      accountId: histories.accountId,
      protocol: histories.history,
      daily: histories.daily,
      syncedTo: histories.syncedTo,
    })
    .from(histories)
    .where(isNotNull(histories.accountId));
export const feedOfRow = ({
  accountId,
  daily,
  ...feed
}: Awaited<ReturnType<typeof feedRows>>[number]): InterestFeed[] =>
  accountId === null ? [] : [{ ...feed, accountId, daily: daily ?? false }];

export const d1Histories = (db: DrizzleD1Database): HistoryStore => ({
  connect: async (exchange, places, feeds, now) => {
    const [first, ...rest] = [
      ...places.map((place) =>
        db
          .insert(accounts)
          .values({ ...place, type: "exchange", createdAt: now })
          .onConflictDoNothing(),
      ),
      ...feeds.map(({ protocol, ...feed }) =>
        db
          .insert(histories)
          .values({ exchange, history: protocol, ...feed })
          .onConflictDoNothing(),
      ),
    ];
    if (first) await db.batch([first, ...rest]);
  },
  list: (exchange) =>
    db
      .select({
        history: histories.history,
        cursor: histories.cursor,
        busySince: histories.busySince,
      })
      .from(histories)
      .where(eq(histories.exchange, exchange)),
  busy: async (exchange, history, at) => {
    const [row] = await db
      .insert(histories)
      .values({ exchange, history, busySince: at })
      .onConflictDoUpdate({
        target: [histories.exchange, histories.history],
        set: { busySince: sql`coalesce(${histories.busySince}, excluded.busy_since)` },
      })
      .returning({ busySince: histories.busySince });
    return row?.busySince ?? at;
  },
  syncedTo: async (history, exchanges) => {
    const rows = await db
      .select({ exchange: histories.exchange, syncedTo: histories.syncedTo })
      .from(histories)
      .where(and(eq(histories.history, history), inArray(histories.exchange, exchanges)));
    return exchanges.map((id) => rows.find(({ exchange }) => exchange === id)?.syncedTo ?? null);
  },
});
