import { env, exports } from "cloudflare:workers";
import { AssetDetail, Assets } from "@stackwatch/contract/assets";
import { LatestSnapshot } from "@stackwatch/contract/snapshots";
import { decimal } from "@stackwatch/core/common/decimal";
import { drizzle } from "drizzle-orm/d1";
import { expect, it } from "vitest";
import { loaded, taken, traded } from "../../test/rows.ts";
import { payouts, snapshotPositions, snapshots, trades } from "../db/schema.ts";

const get = async (path: string) =>
  (await exports.default.fetch(`https://stackwatch.test/api/${path}`)).json();

const db = () => drizzle(env.DB);
const position = (asset: string, qty: string, price: string | null) => ({
  accountId: "bybit",
  asset,
  type: "wallet" as const,
  qty: decimal(qty),
  priceUsd: price === null ? null : decimal(price),
  valueUsd: price === null ? null : decimal(qty).times(decimal(price)),
  stale: false,
});

it("gives the assets of the latest snapshot with what the trades say of them", async () => {
  await loaded({ trades: Date.now() });
  await db()
    .insert(trades)
    .values({
      accountId: "bybit",
      source: "bybit",
      externalId: "1",
      asset: "SOL",
      side: "buy",
      qty: decimal("20"),
      priceUsd: decimal("80"),
      quoteAsset: "USDT",
      feeQty: decimal("0"),
      feeAsset: "USDT",
      feeUsd: decimal("0"),
      at: 1_797_300_000_000,
    });
  await db()
    .insert(snapshots)
    .values([
      {
        id: 1,
        takenAt: 1_797_300_000_000,
        totalUsd: decimal("9"),
        status: "ok",
        exchangesRead: true,
      },
      {
        id: 2,
        takenAt: 1_797_303_600_000,
        totalUsd: decimal("10000"),
        status: "ok",
        exchangesRead: true,
      },
    ]);
  await db()
    .insert(snapshotPositions)
    .values([
      { snapshotId: 1, ...position("OLD", "9", "1") },
      { snapshotId: 2, ...position("GIFT", "7", null) },
      { snapshotId: 2, ...position("SOL", "25", "100") },
      { snapshotId: 2, ...position("USDT", "7500", "1") },
    ]);

  const none = { averagePriceUsd: null, unrealizedPnl: null, tradesQty: null, stale: false };
  expect(Assets.parse(await get("assets"))).toEqual({
    historyComplete: true,
    assets: [
      { ...none, asset: "GIFT", qty: "7", priceUsd: null, valueUsd: null, share: null },
      {
        asset: "SOL",
        qty: "25",
        priceUsd: "100",
        valueUsd: "2500",
        share: "0.25",
        stale: false,
        averagePriceUsd: "80",
        // (100 − 80) × 25, of the 2000 at the average price.
        unrealizedPnl: { usd: "500", ratio: "0.25" },
        tradesQty: "20",
      },
      { ...none, asset: "USDT", qty: "7500", priceUsd: "1", valueUsd: "7500", share: "0.75" },
    ],
  });
  expect(LatestSnapshot.parse(await get("snapshots/latest"))).toEqual({
    snapshot: { takenAt: 1_797_303_600_000, status: "ok" },
  });
});

it("before the first snapshot there are no assets and the history is not complete", async () => {
  expect(await get("assets")).toEqual({ historyComplete: false, assets: [] });
  expect(await get("snapshots/latest")).toEqual({ snapshot: null });
});

const interest = (asset: string, at: number) => ({
  accountId: "bybit-earn",
  protocol: "Flexible Savings",
  externalId: `${asset} ${at}`,
  asset,
  qty: decimal("1"),
  principal: decimal("3"),
  at,
});

it("gives one coin by its own trades and interest, in each account it lies in", async () => {
  const T = 1_797_300_000_000;
  await loaded({ trades: T + 10 });
  await traded(T, "buy", "4", "80", "SOL");
  await traded(T + 1, "sell", "1", "120", "SOL");
  await traded(T - 1, "buy", "1", "2000", "ETH");
  await db()
    .insert(payouts)
    .values([interest("SOL", T + 2), interest("ETH", T + 2)]);
  await taken(T + 3, [
    ["bybit", "SOL", "2", "240"],
    ["bybit-earn", "SOL", "2", "240", "Flexible Savings"],
    ["bybit", "USDT", "720", "720"],
  ]);

  // 4 bought for 320, 1 sold for 120: 40 realized. With 1 of interest 4 cost 240, now worth 480.
  expect(AssetDetail.parse(await get("assets/SOL"))).toEqual({
    historyComplete: false,
    held: {
      asset: "SOL",
      qty: "4",
      priceUsd: "120",
      valueUsd: "480",
      share: "0.4",
      stale: false,
      averagePriceUsd: "60",
      unrealizedPnl: { usd: "240", ratio: "1" },
      tradesQty: null,
      investedUsd: "240",
    },
    averagePriceUsd: "60",
    averageSellPriceUsd: "120",
    realizedPnlUsd: "40",
    positions: [
      {
        account: { id: "bybit", name: "Bybit" },
        protocol: null,
        type: "wallet",
        qty: "2",
        valueUsd: "240",
        stale: false,
        parts: null,
      },
      {
        account: { id: "bybit-earn", name: "Bybit Earn" },
        protocol: "Flexible Savings",
        type: "deposit",
        qty: "2",
        valueUsd: "240",
        stale: false,
        parts: null,
      },
    ],
  });
});

it("a coin there is nothing of is an empty answer, not an error", async () => {
  expect(await get("assets/DOGE")).toEqual({
    historyComplete: false,
    held: null,
    averagePriceUsd: null,
    averageSellPriceUsd: null,
    realizedPnlUsd: null,
    positions: [],
  });
});
