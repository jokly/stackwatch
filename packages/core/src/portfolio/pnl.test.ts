import { expect, it } from "vitest";
import type { PeriodCost } from "../trades/cost.ts";
import { type Decimal, decimal } from "../common/decimal.ts";
import { coinDetail, coinPnl, totalPnl } from "./pnl.ts";
import type { Snapshot } from "./snapshot.ts";
import type { Trade } from "../trades/trade.ts";

const TAKEN = 1000;
const SNAPSHOT: Snapshot = {
  takenAt: TAKEN,
  status: "ok",
  accounts: null,
  exchangesRead: true,
  totalUsd: decimal("300"),
  positions: [
    {
      accountId: "bybit",
      asset: "SOL",
      type: "wallet",
      protocol: null,
      qty: decimal("2"),
      priceUsd: decimal("150"),
      valueUsd: decimal("300"),
      stale: true,
    },
  ],
};
const cost = (asset: string, qty: string): PeriodCost => ({
  asset,
  qty: decimal(qty),
  averagePriceUsd: decimal("100"),
  realizedPnlUsd: decimal("7"),
  realizedInPeriodUsd: decimal("3"),
  lastPriceUsd: null,
});
const told = (snapshot: Snapshot | null, ...costs: PeriodCost[]) =>
  coinPnl(snapshot, costs, TAKEN).map((coin) => [
    coin.asset,
    coin.qty?.toFixed() ?? null,
    coin.unrealizedPnl?.usd.toFixed() ?? null,
    coin.realizedInPeriodUsd.toFixed(),
    coin.tradesQty?.toFixed() ?? null,
    coin.stale,
  ]);

it("a coin that is sold out still tells what it brought", () => {
  // 2 × (150 − 100) on what is held.
  expect(told(SNAPSHOT, cost("ETH", "0"), cost("SOL", "2"))).toEqual([
    ["ETH", "0", null, "3", null, false],
    ["SOL", "2", "100", "3", null, true],
  ]);
});

it("a coin withdrawn whole is held no more, and the trades say how much there was", () => {
  expect(told(SNAPSHOT, cost("ETH", "4"))).toEqual([["ETH", "0", null, "3", "4", false]]);
});

it("before the first snapshot nobody knows what is held", () => {
  expect(told(null, cost("SOL", "2"))).toEqual([["SOL", null, null, "3", null, false]]);
});

it("a stablecoin has no PnL", () => {
  expect(told(SNAPSHOT, cost("USDC", "2"))).toEqual([]);
});

/** Total, realized, unrealized, the coins without a price and the ones that differ. */
function all(snapshot: Snapshot, ...costs: PeriodCost[]) {
  const pnl = totalPnl(snapshot, costs, TAKEN);
  if (!pnl) return null;
  const { totalUsd, realizedUsd, unrealizedUsd, unpriced, differing } = pnl;
  const numbers = [totalUsd, realizedUsd, unrealizedUsd].map((usd) => usd?.toFixed() ?? null);
  return [...numbers, unpriced, differing];
}
const holding = (asset: string, valueUsd: string | null): Snapshot => ({
  ...SNAPSHOT,
  positions: SNAPSHOT.positions.map((position) => ({
    ...position,
    asset,
    valueUsd: valueUsd === null ? null : decimal(valueUsd),
  })),
});

it("the total PnL is of what is held and what is sold, without the stablecoins", () => {
  // 2 × (150 − 100) held; 7 of ETH, 7 of SOL, and none of USDC's 7.
  expect(all(SNAPSHOT, cost("ETH", "0"), cost("SOL", "2"), cost("USDC", "5"))).toEqual([
    "114",
    "14",
    "100",
    [],
    [],
  ]);
});

it("the sums are told coin by coin, of the coins bought only", () => {
  const coins = totalPnl(
    SNAPSHOT,
    [cost("ETH", "0"), cost("SOL", "2"), cost("USDC", "5")],
    TAKEN,
  )?.coins.map(({ asset, realizedUsd, unrealizedUsd }) => [
    asset,
    realizedUsd.toFixed(),
    unrealizedUsd?.toFixed() ?? null,
  ]);
  expect(coins).toEqual([
    ["ETH", "7", null],
    ["SOL", "7", "100"],
  ]);
});

it("what is invested is what the coins held at a price cost, not the ones without one", () => {
  // SOL: 2 held at an average of 100; GIFT has no price.
  const positions = [...SNAPSHOT.positions, ...holding("GIFT", null).positions];
  const costs = [cost("SOL", "2"), cost("GIFT", "2"), cost("ETH", "0")];
  expect(totalPnl({ ...SNAPSHOT, positions }, costs, TAKEN)?.investedUsd?.toFixed()).toBe("200");
  expect(totalPnl(holding("GIFT", null), [cost("GIFT", "2")], TAKEN)?.investedUsd).toBeNull();
});

it("with every coin sold the total PnL is the realized one", () => {
  expect(all({ ...SNAPSHOT, positions: [] }, cost("ETH", "0"))).toEqual(["7", "7", "0", [], []]);
});

it("a coin that is held and has no price is named, the sum is of the others", () => {
  const positions = [...SNAPSHOT.positions, ...holding("GIFT", null).positions];
  const costs = [cost("SOL", "2"), cost("GIFT", "2"), cost("ETH", "0")];
  expect(all({ ...SNAPSHOT, positions }, ...costs)).toEqual(["121", "21", "100", ["GIFT"], []]);
});

it("where no coin that is held has a price the unrealized and the total are not known", () => {
  expect(all(holding("GIFT", null), cost("GIFT", "2"), cost("ETH", "0"))).toEqual([
    null,
    "14",
    null,
    ["GIFT"],
    [],
  ]);
});

it("a coin there is less of than the trades add up to is named", () => {
  // ETH is withdrawn whole: 4 by the trades, none held.
  const costs = [cost("SOL", "2"), cost("ETH", "4")];
  expect(all(SNAPSHOT, ...costs)).toEqual(["114", "14", "100", [], ["ETH"]]);
});

it("a coin without a price is not named for what a wallet has on top of the trades", () => {
  const { positions, ...snapshot } = holding("GIFT", null);
  const inWallet = positions.map((position) => ({ ...position, accountId: "evm:0x1" }));
  expect(all({ ...snapshot, positions: inWallet }, cost("GIFT", "0"))).toEqual([
    "7",
    "7",
    "0",
    [],
    [],
  ]);
});

it("a coin written off by a sale is not named, though it is still held without a price", () => {
  // 2 are held: none, or crumbs of less than $1, are left of it by the trades.
  for (const left of ["0", "0.009"])
    expect(all(holding("GIFT", null), cost("GIFT", left))).toEqual(["7", "7", "0", [], []]);
});

it("a coin written off by a sale and still held at a price of zero loses once", () => {
  // The 7 of the sale; the 2 held are not lost again at (0 − 100) × 2.
  const zero = {
    ...holding("GIFT", "0"),
    positions: holding("GIFT", "0").positions.map((p) => ({ ...p, priceUsd: decimal("0") })),
  };
  expect(all(zero, cost("GIFT", "0"))).toEqual(["7", "7", "0", [], []]);
  expect(told(zero, cost("GIFT", "0"))).toEqual([["GIFT", "2", null, "3", null, true]]);
});

it("a coin bought for crumbs and held keeps its gain", () => {
  // 2 bought at 0.4 and held at 150: 2 × (150 − 0.4) = 299.2, and the 7 of a sale.
  const cheap = { ...cost("SOL", "2"), averagePriceUsd: decimal("0.4") };
  expect(all(SNAPSHOT, cheap)).toEqual(["306.2", "7", "299.2", [], []]);
});

it("a coin without a price is named also when most of it was not bought", () => {
  // 300 are held, and one was bought.
  const { positions } = holding("GIFT", null);
  const mostly = { ...SNAPSHOT, positions: positions.map((p) => ({ ...p, qty: decimal("300") })) };
  expect(all(mostly, cost("GIFT", "1"))?.[3]).toEqual(["GIFT"]);
});

it("where the trades bought no coin there is no total PnL, not a zero", () => {
  const onlySold = { ...cost("SOL", "0"), averagePriceUsd: null, realizedPnlUsd: decimal("0") };
  expect(all(SNAPSHOT)).toBeNull();
  expect(all(SNAPSHOT, cost("USDC", "5"), onlySold)).toBeNull();
});

const traded = (asset: string, side: Trade["side"], qty: string, price: string): Trade => ({
  asset,
  side,
  qty: decimal(qty),
  priceUsd: decimal(price),
  quoteAsset: "USDT",
  feeQty: decimal("0"),
  feeAsset: "USDT",
  feeUsd: decimal("0"),
  at: 0,
});
const text = (n: Decimal | null | undefined) => n?.toFixed() ?? null;
/** What the card of a coin shows, as text. */
function detail(asset: string, snapshot: Snapshot | null, ...trades: Trade[]) {
  const { holding: held, positions, ...card } = coinDetail(asset, snapshot, trades, TAKEN);
  return {
    accounts: positions.map(({ accountId }) => accountId),
    averagePriceUsd: text(card.averagePriceUsd),
    averageSellPriceUsd: text(card.averageSellPriceUsd),
    realizedPnlUsd: text(card.realizedPnlUsd),
    qty: text(held?.qty),
    share: text(held?.share),
    investedUsd: text(held?.investedUsd),
    unrealizedUsd: text(held?.unrealizedPnl?.usd),
  };
}

it("a coin's card is of its own positions, its share of the whole and what its sells brought", () => {
  const eth = { ...SNAPSHOT.positions[0]!, asset: "ETH", accountId: "evm:0x1" };
  const snapshot = {
    ...SNAPSHOT,
    totalUsd: decimal("600"),
    positions: [...SNAPSHOT.positions, eth],
  };
  // 3 bought at 100, 1 sold at 160: 60 realized; 2 held at 150 cost 200 and gained 100.
  const trades = [traded("SOL", "buy", "3", "100"), traded("SOL", "sell", "1", "160")];
  expect(detail("SOL", snapshot, ...trades)).toEqual({
    accounts: ["bybit"],
    averagePriceUsd: "100",
    averageSellPriceUsd: "160",
    realizedPnlUsd: "60",
    qty: "2",
    share: "0.5",
    investedUsd: "200",
    unrealizedUsd: "100",
  });
});

it("a stablecoin's card has no prices of its trades nor a PnL", () => {
  const usdc = { ...SNAPSHOT, positions: [{ ...SNAPSHOT.positions[0]!, asset: "USDC" }] };
  const card = detail("USDC", usdc, traded("USDC", "sell", "1", "1"));
  expect([card.averagePriceUsd, card.averageSellPriceUsd, card.realizedPnlUsd]).toEqual([
    null,
    null,
    null,
  ]);
  expect([card.accounts, card.qty]).toEqual([["bybit"], "2"]);
});

it("a coin neither held nor traded has an empty card", () => {
  expect(detail("ETH", SNAPSHOT)).toEqual({
    accounts: [],
    averagePriceUsd: null,
    averageSellPriceUsd: null,
    realizedPnlUsd: null,
    qty: null,
    share: null,
    investedUsd: null,
    unrealizedUsd: null,
  });
});
