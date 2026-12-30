import type { AssetKind } from "@stackwatch/core/portfolio/allocation";
import { MOVE_KINDS, MOVE_STATES } from "@stackwatch/core/moves/move";
import { POSITION_TYPES } from "@stackwatch/core/portfolio/position";
import { SNAPSHOT_STATUSES, type SnapshotAccount } from "@stackwatch/core/portfolio/snapshot";
import type { PnlPoint } from "@stackwatch/core/charts/sums";
import type { Chain } from "@stackwatch/core/assets/chain";
import { QUOTES, SIDES } from "@stackwatch/core/trades/trade";
import { DIRECTIONS } from "@stackwatch/core/deposits/transfer";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { decimal, decimals, positionParts } from "./columns.ts";

// Times are Unix milliseconds.

/**
 * Where assets are kept. The ones of an exchange come with its first sync, a manual one with its
 * first record, a wallet with its address, and all stay for the snapshots.
 */
export const accounts = sqliteTable("accounts", {
  id: text().primaryKey(),
  type: text({ enum: ["exchange", "evm_wallet", "manual"] }).notNull(),
  name: text().notNull(),
  createdAt: integer("created_at").notNull(),
  /** Of a wallet, spelled as it was added. */
  address: text(),
  /** When a wallet was disconnected: it is not read any more. */
  archivedAt: integer("archived_at"),
  /** How far the transactions of a wallet are looked through for transfers. */
  transfersSyncedTo: integer("transfers_synced_to"),
  /** How much of its history is asked for at once; none: `SPAN`. */
  transfersSpan: integer("transfers_span"),
  /** When its history was asked for last: the one that waited longest goes first. */
  transfersAskedAt: integer("transfers_asked_at"),
});

/**
 * One row per execution: an order of an exchange may have several.
 *
 * A migration that rebuilds this table drops its triggers of `0000_init`: write them again
 * (`snapshots.test.ts` fails without them).
 */
export const trades = sqliteTable(
  "trades",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    /** The ID of the exchange, or `MANUAL`. */
    source: text().notNull(),
    /** The exchange's ID of the execution, its own in each; a manual trade has none. */
    externalId: text("external_id"),
    /** The exchange's too, the same for every execution of the order. */
    orderId: text("order_id"),
    asset: text().notNull(),
    side: text({ enum: SIDES }).notNull(),
    qty: decimal().notNull(),
    priceUsd: decimal("price_usd").notNull(),
    quoteAsset: text("quote_asset", { enum: QUOTES }).notNull(),
    feeQty: decimal("fee_qty").notNull(),
    feeAsset: text("fee_asset").notNull(),
    feeUsd: decimal("fee_usd").notNull(),
    at: integer("ts").notNull(),
  },
  (table) => [
    uniqueIndex("trades_external_id").on(table.source, table.externalId),
    index("trades_order_id").on(table.orderId),
    // A coin's own trades: its card and the filter of the list.
    index("trades_asset").on(table.asset, table.at),
  ],
);

/** What is held outside the sources, as a person wrote it down. Manual trades do not change it. */
export const manualBalances = sqliteTable(
  "manual_balances",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    asset: text().notNull(),
    qty: decimal().notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.asset] })],
);

/** One portfolio at one time, about 24 a day. */
export const snapshots = sqliteTable(
  "snapshots",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    takenAt: integer("taken_at").notNull(),
    totalUsd: decimal("total_usd").notNull(),
    status: text({ enum: SNAPSHOT_STATUSES }).notNull(),
    /** Null in the ones from before this column. */
    accounts: text({ mode: "json" }).$type<SnapshotAccount[]>(),
    /** Every exchange connected then has answered. The default is what a column added later needs. */
    exchangesRead: integer("exchanges_read", { mode: "boolean" }).notNull().default(false),
    /**
     * What the charts need of it (`core/charts/sums.ts`), null until it is counted after the snapshot. A
     * trade or interest of its time or before makes `pnl` null again: the triggers of `0000_init`.
     */
    pnl: decimals<keyof PnlPoint>("pnl"),
    kinds: decimals<AssetKind>("kinds"),
    /** The coins `pnl` is without, as nobody told their price: written with it, and as old as it. */
    unpriced: text({ mode: "json" }).$type<string[]>(),
    /** What the portfolio is compared with, held or not. Null: nobody told the price then. */
    btcUsd: decimal("btc_usd"),
    ethUsd: decimal("eth_usd"),
  },
  (table) => [
    index("snapshots_taken_at").on(table.takenAt),
    // Only those to count: the rest is not read to find them.
    index("snapshots_uncounted")
      .on(table.takenAt)
      .where(sql`${table.pnl} is null or ${table.kinds} is null`),
    // For the triggers: a trade of the past reads only the PnL there is to make null.
    index("snapshots_counted")
      .on(table.takenAt)
      .where(sql`${table.pnl} is not null`),
  ],
);

export const snapshotPositions = sqliteTable(
  "snapshot_positions",
  {
    snapshotId: integer("snapshot_id")
      .notNull()
      .references(() => snapshots.id),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    asset: text().notNull(),
    type: text("position_type", { enum: POSITION_TYPES }).notNull(),
    /** Null for what lies in the account itself. */
    protocol: text(),
    /** Below zero for a loan, and so is the value. */
    qty: decimal().notNull(),
    priceUsd: decimal("price_usd"),
    valueUsd: decimal("value_usd"),
    /** Only of a share (sUSDS); null also when nobody told it. */
    rate: decimal(),
    stale: integer({ mode: "boolean" }).notNull(),
    /** Only of a wallet; null in the ones from before this column. Read by `latest` alone. */
    parts: positionParts(),
  },
  (table) => [
    uniqueIndex("snapshot_positions_unique").on(
      table.snapshotId,
      table.accountId,
      table.asset,
      table.type,
      // Keeps only deposits apart: to SQLite two nulls are not the same.
      table.protocol,
    ),
    // One asset through the snapshots: in which protocols it was (`held` in `transfers.ts`).
    index("snapshot_positions_asset").on(table.accountId, table.asset, table.snapshotId),
  ],
);

/**
 * The interest exchanges have paid, a row each time: a coin may get two a day.
 *
 * A migration that rebuilds this table drops its trigger of `0000_init`: write it again
 * (`snapshots.test.ts` fails without them).
 */
export const payouts = sqliteTable(
  "payouts",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    /** The kind of the deposit: `Flexible Savings`. */
    protocol: text().notNull(),
    /** The exchange's ID, its own for each kind. */
    externalId: text("external_id").notNull(),
    asset: text().notNull(),
    /** The exchange's ID of the product; null when it tells none. */
    product: text("product_id"),
    qty: decimal().notNull(),
    /** What it was paid on. */
    principal: decimal().notNull(),
    at: integer("ts").notNull(),
  },
  (table) => [
    uniqueIndex("payouts_external_id").on(table.accountId, table.protocol, table.externalId),
    index("payouts_ts").on(table.at),
    index("payouts_asset").on(table.asset, table.at),
  ],
);

/** How far each history of an exchange is loaded. */
export const histories = sqliteTable(
  "histories",
  {
    /** Its ID. */
    exchange: text().notNull(),
    /** `trades`, `moves`, or the kind of deposit whose interest it is: `Flexible Savings`. */
    history: text().notNull(),
    /** What only the exchange can read: where it goes on from. */
    cursor: text(),
    /** Nothing older than this is missing. */
    syncedTo: integer("synced_to"),
    /** Since when the exchange has asked to come later, with nothing loaded since. */
    busySince: integer("busy_since"),
    /** Where the deposit is; only of interest, as `daily`. */
    accountId: text("account_id").references(() => accounts.id),
    /** Whether it is paid each day. */
    daily: integer({ mode: "boolean" }),
  },
  (table) => [primaryKey({ columns: [table.exchange, table.history] })],
);

/**
 * A coin that came into an exchange or left it, a row per deposit or withdrawal: history only. Kept whole,
 * stablecoins too, for the charts to come.
 */
export const moves = sqliteTable(
  "moves",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    /** Its ID. */
    exchange: text().notNull(),
    kind: text({ enum: MOVE_KINDS }).notNull(),
    /** The exchange's ID, its own in each kind. */
    externalId: text("external_id").notNull(),
    asset: text().notNull(),
    qty: decimal().notNull(),
    /** As the exchange tells it, not added to the quantity. */
    feeQty: decimal("fee_qty").notNull(),
    /** Null for a move inside the exchange. */
    chain: text(),
    /** The public address on the chain; never what the exchange tells of a move inside it. */
    address: text(),
    txId: text("tx_id"),
    /** Updated while the move is on its way. */
    state: text({ enum: MOVE_STATES }).notNull(),
    at: integer("ts").notNull(),
  },
  (table) => [
    uniqueIndex("moves_external_id").on(table.exchange, table.kind, table.externalId),
    index("moves_ts").on(table.at),
  ],
);

/** Put into a deposit or taken out of it, as a person wrote it down or a wallet's history tells. */
export const transfers = sqliteTable(
  "transfers",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    protocol: text().notNull(),
    /** Of the deposit; the quantity is of the coin it is paid in: USDS for sUSDS. */
    asset: text().notNull(),
    direction: text({ enum: DIRECTIONS }).notNull(),
    qty: decimal().notNull(),
    at: integer("ts").notNull(),
    /** Of one found in a wallet's history; a person's own record has neither. */
    chain: text().$type<Chain>(),
    txHash: text("tx_hash"),
    /** A found one the person does not count: it stays, or the next sync would find it again. */
    ignoredAt: integer("ignored_at"),
  },
  // Each transfer of a transaction once: to SQLite two nulls are not the same.
  (table) => [
    uniqueIndex("transfers_tx").on(
      table.accountId,
      table.chain,
      table.txHash,
      table.protocol,
      table.asset,
      table.direction,
    ),
  ],
);

/** What looks like a transfer in a wallet's history, but of no deposit or amount known. */
export const unmatchedTransactions = sqliteTable(
  "unmatched_transactions",
  {
    id: integer().primaryKey({ autoIncrement: true }),
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    chain: text().$type<Chain>().notNull(),
    txHash: text("tx_hash").notNull(),
    at: integer("ts").notNull(),
    /** The person has seen it: it stays, or the next sync would find it again. */
    dismissedAt: integer("dismissed_at"),
  },
  (table) => [
    uniqueIndex("unmatched_transactions_tx").on(table.accountId, table.chain, table.txHash),
  ],
);

/** The share token a wallet got for a deposit: it stays after the deposit is taken out whole. */
export const depositReceipts = sqliteTable(
  "deposit_receipts",
  {
    accountId: text("account_id")
      .notNull()
      .references(() => accounts.id),
    chain: text().$type<Chain>().notNull(),
    contract: text().notNull(),
    protocol: text().notNull(),
    asset: text().notNull(),
    /** The contract of the coin the deposit is in. */
    coin: text().notNull(),
  },
  (table) => [primaryKey({ columns: [table.accountId, table.chain, table.contract] })],
);

/** Where a person keeps dollars besides crypto. A deleted one stays while a record has it. */
export const capitalAccounts = sqliteTable("capital_accounts", {
  id: integer().primaryKey({ autoIncrement: true }),
  name: text().notNull(),
  createdAt: integer("created_at").notNull(),
  archivedAt: integer("archived_at"),
});

/** A day a person wrote down what is on the accounts. Nobody else knows it: never lose one. */
export const capitalRecords = sqliteTable("capital_records", {
  id: integer().primaryKey({ autoIncrement: true }),
  /** `2026-12-31`, of the person's calendar. */
  day: text().notNull().unique(),
  /** What time the amounts are of: the last snapshot by then goes with them. */
  at: integer("ts").notNull(),
});

/** No row: the account was not written down, which is not a zero. */
export const capitalAmounts = sqliteTable(
  "capital_amounts",
  {
    recordId: integer("record_id")
      .notNull()
      .references(() => capitalRecords.id),
    accountId: integer("account_id")
      .notNull()
      .references(() => capitalAccounts.id),
    usd: decimal().notNull(),
  },
  (table) => [primaryKey({ columns: [table.recordId, table.accountId] })],
);

/** One row per source: an exchange or the source of the wallets by its ID, `prices`. */
export const syncState = sqliteTable("sync_state", {
  source: text().primaryKey(),
  lastOkAt: integer("last_ok_at"),
  lastError: text("last_error"),
  lastErrorAt: integer("last_error_at"),
});

/** What a source says about its API key, one row per source. The key itself is never here. */
export const sourceKeys = sqliteTable("source_keys", {
  source: text().primaryKey(),
  checkedAt: integer("checked_at").notNull(),
  expiresAt: integer("expires_at"),
  readOnly: integer("read_only", { mode: "boolean" }).notNull(),
});

/** What Bybit's spot trades for USDT: manual records can be only of these and of USDT itself. */
export const coins = sqliteTable("coins", {
  symbol: text().primaryKey(),
  /** When Bybit named it last, the same for the whole list. */
  listedAt: integer("listed_at").notNull(),
});

/**
 * The coins of the exchanges off Bybit's spot, priced by DefiLlama by the contract an exchange tells. A coin with no
 * chain is asked about again a day after `checked_at`.
 */
export const priceLinks = sqliteTable("price_links", {
  asset: text().primaryKey(),
  /** DefiLlama's name of it: `ethereum`. */
  chain: text(),
  contract: text(),
  checkedAt: integer("checked_at").notNull(),
});
