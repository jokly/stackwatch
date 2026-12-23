import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import type { Position } from "../portfolio/position.ts";
import type { Snapshot } from "../portfolio/snapshot.ts";
import { sumsOf } from "./sums.ts";
import type { Trade } from "../trades/trade.ts";

const DAY = 24 * 3_600_000;
const held = (asset: string, qty: string, price: string, protocol: string | null = null) =>
  ({
    accountId: protocol ? "evm:0x1" : "bybit",
    asset,
    type: protocol ? "deposit" : qty.startsWith("-") ? "loan" : "wallet",
    protocol,
    qty: decimal(qty),
    priceUsd: decimal(price),
    valueUsd: decimal(qty).times(price),
    stale: false,
  }) satisfies Position;
const taken = (at: number, total: string, positions: Position[]): Snapshot => ({
  takenAt: at,
  status: "ok",
  totalUsd: decimal(total),
  positions,
  accounts: null,
  exchangesRead: true,
});
const traded = (side: Trade["side"], qty: string, price: string, at: number): Trade => ({
  asset: "BTC",
  side,
  qty: decimal(qty),
  priceUsd: decimal(price),
  quoteAsset: "USDT",
  feeQty: decimal("0"),
  feeAsset: "USDT",
  feeUsd: decimal("0"),
  at,
});
const text = (value: { toFixed(): string } | null | undefined) => value?.toFixed() ?? null;

it("counts the PnL of each snapshot by the trades up to it, and the share of each kind", () => {
  const trades = [traded("buy", "1", "100", 0), traded("sell", "0.5", "130", 1.5 * DAY)];
  const snapshots = [
    // 120 of BTC, 100 idle, 100 in Aave.
    taken(DAY, "320", [
      held("BTC", "1", "120"),
      held("USDT", "100", "1"),
      held("USDC", "100", "1", "Aave"),
    ]),
    // 70 of BTC, 165 idle, 100 in Aave, 35 owed.
    taken(2 * DAY, "300", [
      held("BTC", "0.5", "140"),
      held("USDT", "165", "1"),
      held("USDC", "100", "1", "Aave"),
      held("USDT", "-35", "1"),
    ]),
  ];
  const [first, second] = sumsOf(snapshots, trades, 2 * DAY);
  // 1 × (120 − 100) held.
  expect(
    [first?.pnl?.totalUsd, first?.pnl?.realizedUsd, first?.pnl?.unrealizedUsd].map(text),
  ).toEqual(["20", "0", "20"]);
  // Sold 0.5 × (130 − 100), and 0.5 × (140 − 100) held.
  expect(
    [second?.pnl?.totalUsd, second?.pnl?.realizedUsd, second?.pnl?.unrealizedUsd].map(text),
  ).toEqual(["35", "15", "20"]);
  expect(Object.values(first?.kinds ?? {}).map(text)).toEqual(["0.375", "0.3125", "0.3125", "0"]);
  // A debt is a share below zero: the rest is over 100%.
  expect(Object.values(second?.kinds ?? {}).map(text)).toEqual([
    "0.233333333333333333",
    "0.55",
    "0.333333333333333333",
    "-0.116666666666666667",
  ]);
});

it("leaves a snapshot the trades are not loaded up to, and is all null with no coin bought", () => {
  const snapshot = taken(DAY, "100", [held("USDT", "100", "1")]);
  expect(sumsOf([snapshot], [], DAY - 1)[0]?.pnl).toBeNull();
  expect(sumsOf([snapshot], [], DAY)[0]?.pnl).toEqual({
    totalUsd: null,
    realizedUsd: null,
    unrealizedUsd: null,
  });
});

it("names the coins the PnL is without, but not one that is written off and still lies there", () => {
  const gift = { ...held("BTC", "1", "1"), priceUsd: null, valueUsd: null };
  const snapshots = [taken(DAY, "0", [gift]), taken(3 * DAY, "0", [gift])];
  const trades = [traded("buy", "1", "500", 0), traded("sell", "1", "0", 2 * DAY)];
  const sums = sumsOf(snapshots, trades, 3 * DAY);
  expect(sums.map(({ unpriced }) => unpriced)).toEqual([["BTC"], []]);
  expect(sums.map(({ pnl }) => text(pnl?.totalUsd))).toEqual([null, "-500"]);
  expect(sumsOf(snapshots, trades, 0)[0]?.unpriced).toBeNull();
});
