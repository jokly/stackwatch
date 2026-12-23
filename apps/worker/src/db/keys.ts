import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { KeyStore } from "../use-cases/history.ts";
import type { KnownKeys } from "../use-cases/status.ts";
import { sourceKeys } from "./schema.ts";

export const d1Keys = (db: DrizzleD1Database): KeyStore & KnownKeys => ({
  list: () => db.select().from(sourceKeys),
  put: async (key) => {
    await db
      .insert(sourceKeys)
      .values(key)
      .onConflictDoUpdate({ target: sourceKeys.source, set: key });
  },
});
