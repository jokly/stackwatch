import type { Wallet } from "@stackwatch/core/wallets/wallet";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { PortfolioAccounts } from "../use-cases/portfolio.ts";
import type { WalletStore } from "../use-cases/wallets.ts";
import { accounts } from "./schema.ts";

export const d1Accounts = (db: DrizzleD1Database): PortfolioAccounts => ({
  oldestFirst: async () => {
    const rows = await db
      .select({ id: accounts.id, name: accounts.name, type: accounts.type })
      .from(accounts)
      .orderBy(accounts.createdAt, accounts.id);
    return rows.map(({ type, ...account }) => ({
      ...account,
      kind: type === "evm_wallet" ? "wallet" : type,
    }));
  },
});

export const d1Wallets = (db: DrizzleD1Database): WalletStore => ({
  connected: async () => {
    const rows = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.type, "evm_wallet"), isNull(accounts.archivedAt)))
      .orderBy(accounts.createdAt, accounts.id);
    return rows.flatMap(({ id, name, address }): Wallet[] =>
      address === null ? [] : [{ accountId: id, name, address }],
    );
  },
  connect: async ({ accountId, name, address }, now) => {
    await db
      .insert(accounts)
      .values({ id: accountId, type: "evm_wallet", name, address, createdAt: now })
      // One that was disconnected: its snapshots are there.
      .onConflictDoUpdate({
        target: accounts.id,
        set: { name, address, archivedAt: null },
        setWhere: isNotNull(accounts.archivedAt),
      });
  },
  disconnect: async (accountId, now) => {
    const { meta } = await db
      .update(accounts)
      .set({ archivedAt: now })
      .where(
        and(
          eq(accounts.id, accountId),
          eq(accounts.type, "evm_wallet"),
          isNull(accounts.archivedAt),
        ),
      );
    return meta.changes > 0;
  },
});
