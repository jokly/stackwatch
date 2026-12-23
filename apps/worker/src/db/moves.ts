import { and, desc, eq, getTableColumns, gte, lt, or, sql } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { alias } from "drizzle-orm/sqlite-core";
import { type ImportedMoves, MOVES } from "../use-cases/history.ts";
import type { MoveStore } from "../use-cases/moves.ts";
import { moved } from "./histories.ts";
import { accounts, moves } from "./schema.ts";

const exchanges = alias(accounts, "exchanges");

export const d1Moves = (db: DrizzleD1Database): MoveStore & ImportedMoves => ({
  add: async (exchange, found, loaded) => {
    await db.batch([
      moved(db, { exchange, history: MOVES }, loaded),
      ...found.map((move) =>
        db
          .insert(moves)
          .values({ ...move, exchange })
          .onConflictDoUpdate({
            target: [moves.exchange, moves.kind, moves.externalId],
            // The time of one on its way may be a stand-in: it changes only with the state.
            set: {
              at: sql`case when ${moves.state} = excluded.state then ${moves.at} else excluded.ts end`,
              state: move.state,
              txId: move.txId,
            },
          }),
      ),
    ]);
  },
  latest: ({ asset, before, from, to, limit }) =>
    db
      .select({ ...getTableColumns(moves), exchange: exchanges.name, wallet: accounts.name })
      .from(moves)
      // Its account is there before its first move.
      .innerJoin(exchanges, eq(exchanges.id, moves.exchange))
      // Spelled as it was added, or as the chain spells it: the case tells nothing.
      .leftJoin(
        accounts,
        and(
          eq(accounts.type, "evm_wallet"),
          sql`lower(${accounts.address}) = lower(${moves.address})`,
        ),
      )
      .where(
        and(
          asset === undefined ? undefined : eq(moves.asset, asset),
          gte(moves.at, from),
          lt(moves.at, to),
          before &&
            or(lt(moves.at, before.at), and(eq(moves.at, before.at), lt(moves.id, before.id))),
        ),
      )
      .orderBy(desc(moves.at), desc(moves.id))
      .limit(limit),
});
