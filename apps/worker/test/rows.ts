import { env } from "cloudflare:workers";
import { decimal } from "@stackwatch/core/common/decimal";
import { drizzle } from "drizzle-orm/d1";
import { accounts, histories, snapshotPositions, snapshots, trades } from "../src/db/schema.ts";

const db = () => drizzle(env.DB);

/** The histories of Bybit's interest: where the deposit is and whether it is paid each day. */
const FEEDS = {
  flexible: { accountId: "bybit-earn", history: "Flexible Savings", daily: true },
  onchain: { accountId: "bybit-earn", history: "On-chain Earn", daily: false },
  byusdt: { accountId: "bybit", history: "Easy Earn", daily: true },
};
type Loaded = "trades" | "moves" | keyof typeof FEEDS;
/**
 * Bybit as it is after its first sync, with its accounts and feeds of interest, and how far each of the
 * histories is loaded. One that is not named stays as it was.
 */
export async function loaded(upTo: Partial<Record<Loaded, number>> = {}) {
  const own = ["trades", "moves"] as const;
  const row = (of: typeof histories.$inferInsert, syncedTo: number | undefined) => {
    const insert = db()
      .insert(histories)
      .values({ ...of, cursor: syncedTo?.toString(), syncedTo });
    const target = [histories.exchange, histories.history];
    return syncedTo === undefined
      ? insert.onConflictDoNothing()
      : insert.onConflictDoUpdate({ target, set: { cursor: String(syncedTo), syncedTo } });
  };
  await db()
    .insert(accounts)
    .values([
      { id: "bybit", type: "exchange", name: "Bybit", createdAt: 0 },
      { id: "bybit-earn", type: "exchange", name: "Bybit Earn", createdAt: 0 },
    ])
    .onConflictDoNothing();
  for (const feed of ["flexible", "onchain", "byusdt"] as const)
    await row({ exchange: "bybit", ...FEEDS[feed] }, upTo[feed]);
  for (const history of own)
    if (upTo[history] !== undefined) await row({ exchange: "bybit", history }, upTo[history]);
}

export type Row = [
  accountId: string,
  asset: string,
  qty: string,
  valueUsd: string | null,
  protocol?: string | null,
];
let lastId = 0;
/** A snapshot of these positions, with the accounts they are on and the ones of Bybit. */
export async function taken(takenAt: number, rows: Row[], status: "ok" | "partial" = "ok") {
  await loaded();
  const id = ++lastId;
  const total = rows.reduce((sum, [, , , usd]) => sum.plus(usd ?? "0"), decimal("0"));
  const ids = [...new Set(["bybit", "bybit-earn", ...rows.map(([accountId]) => accountId)])];
  await db()
    .insert(snapshots)
    .values({
      id,
      takenAt,
      totalUsd: total,
      status,
      accounts: ids.map((accountId) => ({ accountId, stale: false })),
      exchangesRead: true,
    });
  for (const [accountId, asset, qty, valueUsd, protocol = null] of rows)
    await db()
      .insert(snapshotPositions)
      .values({
        snapshotId: id,
        accountId,
        asset,
        type: protocol ? "deposit" : "wallet",
        protocol,
        qty: decimal(qty),
        priceUsd: valueUsd === null ? null : decimal(valueUsd).div(qty),
        valueUsd: valueUsd === null ? null : decimal(valueUsd),
        stale: false,
      });
}

/** A trade of Bybit, without a fee. */
export async function traded(
  at: number,
  side: "buy" | "sell",
  qty: string,
  priceUsd: string,
  asset = "ETH",
) {
  await loaded();
  await db()
    .insert(trades)
    .values({
      accountId: "bybit",
      source: "bybit",
      externalId: `${at} ${side} ${asset}`,
      asset,
      side,
      qty: decimal(qty),
      priceUsd: decimal(priceUsd),
      quoteAsset: "USDT",
      feeQty: decimal("0"),
      feeAsset: "USDT",
      feeUsd: decimal("0"),
      at,
    });
}

/** Interest on BYUSDT, half an hour past midnight UTC. */
export const paid = (day: string, qty: string) => ({
  accountId: "bybit",
  protocol: "Easy Earn",
  externalId: day,
  asset: "BYUSDT",
  qty: decimal(qty),
  principal: decimal("500"),
  at: Date.parse(day) + 30 * 60_000,
});
