CREATE TABLE `accounts` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	`address` text,
	`archived_at` integer,
	`transfers_synced_to` integer,
	`transfers_span` integer,
	`transfers_asked_at` integer
);
--> statement-breakpoint
CREATE TABLE `capital_accounts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_at` integer NOT NULL,
	`archived_at` integer
);
--> statement-breakpoint
CREATE TABLE `capital_amounts` (
	`record_id` integer NOT NULL,
	`account_id` integer NOT NULL,
	`usd` text NOT NULL,
	PRIMARY KEY(`record_id`, `account_id`),
	FOREIGN KEY (`record_id`) REFERENCES `capital_records`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `capital_accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `capital_records` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`day` text NOT NULL,
	`ts` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `capital_records_day_unique` ON `capital_records` (`day`);--> statement-breakpoint
CREATE TABLE `coins` (
	`symbol` text PRIMARY KEY NOT NULL,
	`listed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `deposit_receipts` (
	`account_id` text NOT NULL,
	`chain` text NOT NULL,
	`contract` text NOT NULL,
	`protocol` text NOT NULL,
	`asset` text NOT NULL,
	`coin` text NOT NULL,
	PRIMARY KEY(`account_id`, `chain`, `contract`),
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `histories` (
	`exchange` text NOT NULL,
	`history` text NOT NULL,
	`cursor` text,
	`synced_to` integer,
	`busy_since` integer,
	`account_id` text,
	`daily` integer,
	PRIMARY KEY(`exchange`, `history`),
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `manual_balances` (
	`account_id` text NOT NULL,
	`asset` text NOT NULL,
	`qty` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`account_id`, `asset`),
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `moves` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`exchange` text NOT NULL,
	`kind` text NOT NULL,
	`external_id` text NOT NULL,
	`asset` text NOT NULL,
	`qty` text NOT NULL,
	`fee_qty` text NOT NULL,
	`chain` text,
	`address` text,
	`tx_id` text,
	`state` text NOT NULL,
	`ts` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `moves_external_id` ON `moves` (`exchange`,`kind`,`external_id`);--> statement-breakpoint
CREATE INDEX `moves_ts` ON `moves` (`ts`);--> statement-breakpoint
CREATE TABLE `payouts` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` text NOT NULL,
	`protocol` text NOT NULL,
	`external_id` text NOT NULL,
	`asset` text NOT NULL,
	`product_id` text,
	`qty` text NOT NULL,
	`principal` text NOT NULL,
	`ts` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `payouts_external_id` ON `payouts` (`account_id`,`protocol`,`external_id`);--> statement-breakpoint
CREATE INDEX `payouts_ts` ON `payouts` (`ts`);--> statement-breakpoint
CREATE INDEX `payouts_asset` ON `payouts` (`asset`,`ts`);--> statement-breakpoint
CREATE TABLE `price_links` (
	`asset` text PRIMARY KEY NOT NULL,
	`chain` text,
	`contract` text,
	`checked_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `snapshot_positions` (
	`snapshot_id` integer NOT NULL,
	`account_id` text NOT NULL,
	`asset` text NOT NULL,
	`position_type` text NOT NULL,
	`protocol` text,
	`qty` text NOT NULL,
	`price_usd` text,
	`value_usd` text,
	`stale` integer NOT NULL,
	FOREIGN KEY (`snapshot_id`) REFERENCES `snapshots`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `snapshot_positions_unique` ON `snapshot_positions` (`snapshot_id`,`account_id`,`asset`,`position_type`,`protocol`);--> statement-breakpoint
CREATE INDEX `snapshot_positions_asset` ON `snapshot_positions` (`account_id`,`asset`,`snapshot_id`);--> statement-breakpoint
CREATE TABLE `snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`taken_at` integer NOT NULL,
	`total_usd` text NOT NULL,
	`status` text NOT NULL,
	`accounts` text,
	`exchanges_read` integer DEFAULT false NOT NULL,
	`pnl` text,
	`kinds` text,
	`unpriced` text,
	`btc_usd` text,
	`eth_usd` text
);
--> statement-breakpoint
CREATE INDEX `snapshots_taken_at` ON `snapshots` (`taken_at`);--> statement-breakpoint
CREATE INDEX `snapshots_uncounted` ON `snapshots` (`taken_at`) WHERE "snapshots"."pnl" is null or "snapshots"."kinds" is null;--> statement-breakpoint
CREATE INDEX `snapshots_counted` ON `snapshots` (`taken_at`) WHERE "snapshots"."pnl" is not null;--> statement-breakpoint
CREATE TABLE `source_keys` (
	`source` text PRIMARY KEY NOT NULL,
	`checked_at` integer NOT NULL,
	`expires_at` integer,
	`read_only` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_state` (
	`source` text PRIMARY KEY NOT NULL,
	`last_ok_at` integer,
	`last_error` text,
	`last_error_at` integer
);
--> statement-breakpoint
CREATE TABLE `trades` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` text NOT NULL,
	`source` text NOT NULL,
	`external_id` text,
	`order_id` text,
	`asset` text NOT NULL,
	`side` text NOT NULL,
	`qty` text NOT NULL,
	`price_usd` text NOT NULL,
	`quote_asset` text NOT NULL,
	`fee_qty` text NOT NULL,
	`fee_asset` text NOT NULL,
	`fee_usd` text NOT NULL,
	`ts` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `trades_external_id` ON `trades` (`source`,`external_id`);--> statement-breakpoint
CREATE INDEX `trades_order_id` ON `trades` (`order_id`);--> statement-breakpoint
CREATE INDEX `trades_asset` ON `trades` (`asset`,`ts`);--> statement-breakpoint
CREATE TABLE `transfers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` text NOT NULL,
	`protocol` text NOT NULL,
	`asset` text NOT NULL,
	`direction` text NOT NULL,
	`qty` text NOT NULL,
	`ts` integer NOT NULL,
	`chain` text,
	`tx_hash` text,
	`ignored_at` integer,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `transfers_tx` ON `transfers` (`account_id`,`chain`,`tx_hash`,`protocol`,`asset`,`direction`);--> statement-breakpoint
CREATE TABLE `unmatched_transactions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`account_id` text NOT NULL,
	`chain` text NOT NULL,
	`tx_hash` text NOT NULL,
	`ts` integer NOT NULL,
	`dismissed_at` integer,
	FOREIGN KEY (`account_id`) REFERENCES `accounts`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `unmatched_transactions_tx` ON `unmatched_transactions` (`account_id`,`chain`,`tx_hash`);--> statement-breakpoint
-- Written by hand: `schema.ts` cannot hold triggers, and `drizzle-kit` does not see them.
-- The PnL of a snapshot is of the trades up to it, the interest paid in coins too: one of its time
-- or before that comes later, or goes, makes it null, and it is counted again. Interest only comes.
CREATE TRIGGER `trades_added_uncount` AFTER INSERT ON `trades` BEGIN UPDATE `snapshots` SET `pnl` = NULL WHERE `taken_at` >= NEW.`ts` AND `pnl` IS NOT NULL; END;--> statement-breakpoint
CREATE TRIGGER `trades_removed_uncount` AFTER DELETE ON `trades` BEGIN UPDATE `snapshots` SET `pnl` = NULL WHERE `taken_at` >= OLD.`ts` AND `pnl` IS NOT NULL; END;--> statement-breakpoint
CREATE TRIGGER `trades_changed_uncount` AFTER UPDATE ON `trades` BEGIN UPDATE `snapshots` SET `pnl` = NULL WHERE `taken_at` >= min(OLD.`ts`, NEW.`ts`) AND `pnl` IS NOT NULL; END;--> statement-breakpoint
CREATE TRIGGER `payouts_added_uncount` AFTER INSERT ON `payouts` BEGIN UPDATE `snapshots` SET `pnl` = NULL WHERE `taken_at` >= NEW.`ts` AND `pnl` IS NOT NULL; END;
