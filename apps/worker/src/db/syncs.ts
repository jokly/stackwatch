import type { SourceSync } from "@stackwatch/core/sync/source";
import { gte, isNull, or, type SQL } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { SyncLog } from "../use-cases/log.ts";
import type { SyncStore } from "../use-cases/status.ts";
import { syncState } from "./schema.ts";

export const d1Syncs = (db: DrizzleD1Database): SyncStore & SyncLog => {
  const put = async (source: string, change: Partial<SourceSync>, setWhere?: SQL) => {
    await db
      .insert(syncState)
      .values({ source, ...change })
      .onConflictDoUpdate({ target: syncState.source, set: change, setWhere });
  };

  return {
    list: () => db.select().from(syncState).orderBy(syncState.source),
    succeeded: (source, at) => put(source, { lastOkAt: at }),
    failed: (source, error, at) => put(source, { lastError: error, lastErrorAt: at }),
    failedToo: (source, error, at) =>
      put(
        source,
        { lastError: error, lastErrorAt: at },
        or(isNull(syncState.lastErrorAt), gte(syncState.lastOkAt, syncState.lastErrorAt)),
      ),
  };
};
