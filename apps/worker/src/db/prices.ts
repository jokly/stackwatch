import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { PriceLinks } from "../use-cases/prices.ts";
import { priceLinks } from "./schema.ts";

export const d1PriceLinks = (db: DrizzleD1Database): PriceLinks => ({
  list: async () =>
    (await db.select().from(priceLinks)).map(({ asset, chain, contract, checkedAt }) => ({
      asset,
      token: chain && contract ? { chain, contract } : null,
      checkedAt,
    })),
  save: async ({ asset, token, checkedAt }) => {
    const row = { chain: token?.chain ?? null, contract: token?.contract ?? null, checkedAt };
    await db
      .insert(priceLinks)
      .values({ asset, ...row })
      .onConflictDoUpdate({ target: priceLinks.asset, set: row });
  },
});
