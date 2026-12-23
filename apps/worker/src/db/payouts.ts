import { STABLES } from "@stackwatch/core/assets/asset";
import { and, gte, inArray, lt } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { ImportedPayouts } from "../use-cases/history.ts";
import type { StablePayouts } from "../use-cases/stables.ts";
import type { KnownFeeds } from "../use-cases/transfers.ts";
import { feedOfRow, feedRows, moved } from "./histories.ts";
import { payouts } from "./schema.ts";

export const d1Payouts = (db: DrizzleD1Database): ImportedPayouts & StablePayouts & KnownFeeds => ({
  add: async (exchange, { accountId, protocol }, imported, loaded) => {
    await db.batch([
      moved(db, { exchange, history: protocol }, loaded),
      ...imported.map((payout) =>
        db
          .insert(payouts)
          .values({ ...payout, accountId, protocol })
          .onConflictDoNothing({
            target: [payouts.accountId, payouts.protocol, payouts.externalId],
          }),
      ),
    ]);
  },
  feeds: async () => (await feedRows(db)).flatMap(feedOfRow),
  ofStables: async ({ from, to }) => {
    const [feeds, found] = await db.batch([
      feedRows(db),
      db
        .select({
          accountId: payouts.accountId,
          protocol: payouts.protocol,
          asset: payouts.asset,
          product: payouts.product,
          qty: payouts.qty,
          principal: payouts.principal,
          at: payouts.at,
        })
        .from(payouts)
        .where(and(gte(payouts.at, from), lt(payouts.at, to), inArray(payouts.asset, STABLES)))
        .orderBy(payouts.at),
    ]);
    return { feeds: feeds.flatMap(feedOfRow), payouts: found };
  },
});
