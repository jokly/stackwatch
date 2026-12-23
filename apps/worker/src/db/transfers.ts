import { and, asc, desc, eq, isNotNull, isNull, ne, notExists } from "drizzle-orm";
import { SPAN } from "@stackwatch/core/wallets/walletTransfer";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type { FoundTransfers, TransferStore } from "../use-cases/transfers.ts";
import {
  accounts,
  depositReceipts,
  snapshotPositions,
  transfers,
  unmatchedTransactions,
} from "./schema.ts";

const deposit = {
  accountId: transfers.accountId,
  protocol: transfers.protocol,
  asset: transfers.asset,
  direction: transfers.direction,
  qty: transfers.qty,
  at: transfers.at,
};

export const d1Transfers = (db: DrizzleD1Database): TransferStore => ({
  list: () => db.select(deposit).from(transfers).where(isNull(transfers.ignoredAt)),
  shown: async () => {
    const [listed, unmatched] = await db.batch([
      db
        .select({
          ...deposit,
          id: transfers.id,
          account: accounts.name,
          chain: transfers.chain,
          hash: transfers.txHash,
          ignoredAt: transfers.ignoredAt,
        })
        .from(transfers)
        .innerJoin(accounts, eq(accounts.id, transfers.accountId))
        .orderBy(desc(transfers.at), desc(transfers.id)),
      db
        .select({
          id: unmatchedTransactions.id,
          account: accounts.name,
          chain: unmatchedTransactions.chain,
          hash: unmatchedTransactions.txHash,
          at: unmatchedTransactions.at,
          syncedTo: accounts.transfersSyncedTo,
          archivedAt: accounts.archivedAt,
        })
        .from(unmatchedTransactions)
        .innerJoin(accounts, eq(accounts.id, unmatchedTransactions.accountId))
        .where(
          and(
            isNull(unmatchedTransactions.dismissedAt),
            // Found later, when the source told the share token of a new deposit.
            notExists(
              db
                .select({ id: transfers.id })
                .from(transfers)
                .where(
                  and(
                    eq(transfers.accountId, unmatchedTransactions.accountId),
                    eq(transfers.chain, unmatchedTransactions.chain),
                    eq(transfers.txHash, unmatchedTransactions.txHash),
                  ),
                ),
            ),
          ),
        )
        .orderBy(desc(unmatchedTransactions.at)),
    ]);
    return {
      transfers: listed.map(({ chain, hash, ignoredAt, ...transfer }) => ({
        ...transfer,
        found: chain && hash ? { chain, hash } : null,
        counted: ignoredAt === null,
      })),
      unmatched: unmatched.map(({ archivedAt, ...one }) => ({
        ...one,
        archived: archivedAt !== null,
      })),
    };
  },
  held: ({ accountId, asset }) =>
    db
      .selectDistinct({
        accountId: snapshotPositions.accountId,
        asset: snapshotPositions.asset,
        type: snapshotPositions.type,
        protocol: snapshotPositions.protocol,
      })
      .from(snapshotPositions)
      .where(
        and(
          eq(snapshotPositions.accountId, accountId),
          eq(snapshotPositions.asset, asset),
          ne(snapshotPositions.type, "loan"),
        ),
      ),
  add: async (transfer) => {
    await db.insert(transfers).values(transfer);
  },
  remove: async (id) =>
    (await db.delete(transfers).where(and(eq(transfers.id, id), isNull(transfers.txHash)))).meta
      .changes > 0,
  ignore: async (id, at) =>
    (
      await db
        .update(transfers)
        .set({ ignoredAt: at })
        .where(and(eq(transfers.id, id), isNotNull(transfers.txHash)))
    ).meta.changes > 0,
  dismiss: async (id, at) =>
    (
      await db
        .update(unmatchedTransactions)
        .set({ dismissedAt: at })
        .where(eq(unmatchedTransactions.id, id))
    ).meta.changes > 0,
});

export const d1FoundTransfers = (db: DrizzleD1Database): FoundTransfers => ({
  wallets: async () => {
    const rows = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.type, "evm_wallet"), isNull(accounts.archivedAt)))
      // Never asked: nulls come first.
      .orderBy(asc(accounts.transfersAskedAt), accounts.createdAt, accounts.id);
    return rows.flatMap(({ id, name, address, createdAt, transfersSyncedTo, transfersSpan }) =>
      address === null
        ? []
        : [
            {
              accountId: id,
              name,
              address,
              connectedAt: createdAt,
              syncedTo: transfersSyncedTo,
              span: transfersSpan ?? SPAN,
            },
          ],
    );
  },
  receipts: () => db.select().from(depositReceipts),
  keep: async (receipts) => {
    // One row a statement: a query takes 100 values at most.
    const [first, ...others] = receipts.map((receipt) =>
      db.insert(depositReceipts).values(receipt).onConflictDoNothing(),
    );
    if (first) await db.batch([first, ...others]);
  },
  add: async (accountId, found, { syncedTo, span, askedAt }) => {
    await db.batch([
      db
        .update(accounts)
        .set({ transfersSyncedTo: syncedTo, transfersSpan: span, transfersAskedAt: askedAt })
        .where(eq(accounts.id, accountId)),
      ...found.transfers.map(({ hash, ...transfer }) =>
        db
          .insert(transfers)
          .values({ ...transfer, txHash: hash })
          .onConflictDoNothing(),
      ),
      ...found.unmatched.map(({ chain, hash, at }) =>
        db
          .insert(unmatchedTransactions)
          .values({ accountId, chain, txHash: hash, at })
          .onConflictDoNothing(),
      ),
    ]);
  },
});
