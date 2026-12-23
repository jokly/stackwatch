import { expect, it } from "vitest";
import type { AssetCost } from "../trades/cost.ts";
import { decimal } from "../common/decimal.ts";
import { holdings } from "./holding.ts";
import type { Position } from "./position.ts";
import type { Snapshot } from "./snapshot.ts";

const TAKEN = 1000;

const position = (asset: string, qty: string, price: string | null): Position => ({
  accountId: "bybit",
  asset,
  type: qty.startsWith("-") ? "loan" : "wallet",
  protocol: null,
  qty: decimal(qty),
  priceUsd: price === null ? null : decimal(price),
  valueUsd: price === null ? null : decimal(qty).times(decimal(price)),
  stale: false,
});
const cost = (asset: string, qty: string, average: string, last?: string): AssetCost => ({
  asset,
  qty: decimal(qty),
  averagePriceUsd: decimal(average),
  realizedPnlUsd: decimal("0"),
  lastPriceUsd: last === undefined ? null : decimal(last),
});
const snapshot = (totalUsd: string, ...positions: Position[]): Snapshot => ({
  takenAt: TAKEN,
  status: "ok",
  totalUsd: decimal(totalUsd),
  positions,
  accounts: null,
  exchangesRead: true,
});

const text = (n: { toFixed(): string } | null | undefined) => n?.toFixed() ?? null;
/** The numbers of the first asset as text: what a person checks on paper. */
function first(of: Snapshot, costs: AssetCost[] = [], tradesUpTo: number | null = TAKEN) {
  const [holding] = holdings(of, costs, tradesUpTo);
  if (!holding) return null;
  const { asset, qty, priceUsd, valueUsd, share, unrealizedPnl: pnl, tradesQty } = holding;
  return {
    asset,
    qty: text(qty),
    price: text(priceUsd),
    value: text(valueUsd),
    share: text(share),
    pnl: pnl && [text(pnl.usd), text(pnl.ratio)],
    tradesQty: text(tradesQty),
  };
}

it("the PnL is what is held at today's price against the average one", () => {
  // 2 × 150 = 300 of 1200; (150 − 120) × 2 = 60, of the 240 spent a quarter.
  expect(first(snapshot("1200", position("ETH", "2", "150")), [cost("ETH", "2", "120")])).toEqual({
    asset: "ETH",
    qty: "2",
    price: "150",
    value: "300",
    share: "0.25",
    pnl: ["60", "0.25"],
    tradesQty: null,
  });
});

it("what is owed of a coin is taken off what is held of it", () => {
  // 3 − 1 = 2 at 150; the PnL is of the 2.
  const of = snapshot("300", position("ETH", "3", "150"), position("ETH", "-1", "150"));
  expect(first(of, [cost("ETH", "2", "120")])).toMatchObject({
    qty: "2",
    price: "150",
    value: "300",
    share: "1",
    pnl: ["60", "0.25"],
  });
});

it("a debt has a share below zero and no PnL", () => {
  // −100 of 400.
  const of = snapshot("400", position("ETH", "-1", "100"), position("BTC", "1", "500"));
  expect(first(of, [cost("ETH", "0", "120")])).toMatchObject({ share: "-0.25", pnl: null });
});

it("a portfolio that owes more than it has gives no shares", () => {
  const of = snapshot("-50", position("USDT", "-150", "1"), position("ETH", "1", "100"));
  expect(first(of)).toMatchObject({ value: "-150", share: null });
});

it("a coin without a price has no value, share or PnL, but its quantity is checked", () => {
  expect(first(snapshot("10", position("GIFT", "7", null)), [cost("GIFT", "5", "1")])).toEqual({
    asset: "GIFT",
    qty: "7",
    price: null,
    value: null,
    share: null,
    pnl: null,
    tradesQty: "5",
  });
});

it("a stablecoin has no average price and no PnL, whatever the trades say", () => {
  const [usde] = holdings(
    snapshot("10", position("USDE", "10", "1")),
    [cost("USDE", "4", "0.9")],
    TAKEN,
  );
  expect([usde?.averagePriceUsd, usde?.unrealizedPnl, usde?.tradesQty]).toEqual([null, null, null]);
});

/** What is said of this many SOL when the trades have 200. */
const held = (qty: string, tradesUpTo: number | null = TAKEN) =>
  first(snapshot("1", position("SOL", qty, "10")), [cost("SOL", "200", "1")], tradesUpTo)
    ?.tradesQty;

it("tells the quantity by the trades from 0.5% of difference on", () => {
  // 0.5% of 200 is 1.
  expect([held("199"), held("201"), held("198.99"), held("201.01")]).toEqual([
    null,
    null,
    "200",
    "200",
  ]);
});

/** What is said of half a SOL that no trade tells of. */
const extra = (price: string | null, average: string | null) =>
  first(snapshot("1", position("SOL", "0.5", price)), [
    { ...cost("SOL", "0", "1"), averagePriceUsd: average === null ? null : decimal(average) },
  ])?.tradesQty;

it("a difference under a dollar is crumbs, at today's price or the average one, the more", () => {
  // 0.5 × 1.98 = 0.99, 0.5 × 2 = 1: by today's price, then by the average.
  expect([extra("1.98", "1.5"), extra("2", "1")]).toEqual([null, "0"]);
  // Worth nothing now, it is still what it cost.
  expect([extra("0", "1.98"), extra("0", "2")]).toEqual([null, "0"]);
  expect([extra(null, "1.98"), extra(null, "2")]).toEqual([null, "0"]);
  // Nobody knows what it is worth.
  expect(extra(null, null)).toBe("0");
});

it("does not compare with trades that are not all there at the time of the snapshot", () => {
  expect([held("100", null), held("100", TAKEN - 1)]).toEqual([null, null]);
});

/** What is said of 1 SOL when the trades have 2. */
const compared = (change: Partial<Snapshot>, stale = false) => {
  const of = snapshot("10", { ...position("SOL", "1", "10"), stale });
  return first({ ...of, ...change }, [cost("SOL", "2", "1")])?.tradesQty;
};

it("a wallet that does not answer stops only the coins it had", () => {
  // It has never answered, or had nothing of this coin.
  expect(compared({ status: "partial" })).toBe("2");
  expect(compared({ status: "partial" }, true)).toBeNull();
});

it("without an exchange nothing is compared, also a coin it did not have before", () => {
  expect(compared({ status: "partial", exchangesRead: false })).toBeNull();
  // Bought since the last time it answered.
  const partial = { ...snapshot("1"), status: "partial" as const, exchangesRead: false };
  expect(first(partial, [cost("SOL", "3", "20")])).toBeNull();
});

it("a coin the trades know and the accounts do not stays in the list, crumbs do not", () => {
  // 3 × 20 = 60 USD withdrawn; 0.009 × 100 = 0.9 USD left of a sale.
  const costs = [cost("SOL", "3", "20"), cost("ETH", "0.009", "100")];
  const all = holdings(snapshot("1", position("USDT", "1", "1")), costs, TAKEN);
  expect(all.map(({ asset }) => asset)).toEqual(["USDT", "SOL"]);
  expect(first(snapshot("1"), costs)).toEqual({
    asset: "SOL",
    qty: "0",
    price: null,
    value: "0",
    share: "0",
    pnl: null,
    tradesQty: "3",
  });
});

it("of a coin that came only as rewards all it is worth is PnL, and what is on top is told", () => {
  const rewards = [cost("AVOX", "100", "0")];
  // 100 × 0.05 = 5, of nothing spent: there is no ratio.
  expect(first(snapshot("5", position("AVOX", "100", "0.05")), rewards)).toMatchObject({
    pnl: ["5", null],
    tradesQty: null,
  });
  // 20 more, a dollar, came without a known cost: it is a difference, and in no PnL.
  expect(first(snapshot("6", position("AVOX", "120", "0.05")), rewards)).toMatchObject({
    pnl: ["5", null],
    tradesQty: "100",
  });
  // Without a price any difference is told: of rewards alone no trade tells one either.
  expect(first(snapshot("0", position("AVOX", "120", null)), rewards)).toMatchObject({
    tradesQty: "100",
  });
});

it("crumbs of interest on a coin that is gone are not a difference", () => {
  // Sold whole at 0.04, then 0.004 came for nothing and was converted: worth that much, crumbs.
  const listed = holdings(
    snapshot("10", position("ETH", "1", "10")),
    [cost("MINA", "0.004", "0", "0.04")],
    TAKEN,
  );
  expect(listed.map(({ asset }) => asset)).toEqual(["ETH"]);
});

/** SOL at 10, of which the trades have 200 at 4: on Bybit, then in a wallet. */
const split = (bybit: string, wallet: string) => {
  const inWallet = { ...position("SOL", wallet, "10"), accountId: "evm:0x1" };
  const of = snapshot("10000", position("SOL", bybit, "10"), inWallet);
  const said = first(of, [cost("SOL", "200", "4")]);
  return [said?.qty, said?.value, said?.pnl?.[0], said?.tradesQty];
};

it("what a wallet has on top of the trades is no difference and is in no PnL", () => {
  // 200 × (10 − 4) = 1200.
  expect(split("200", "30")).toEqual(["230", "2300", "1200", null]);
  // Withdrawn from Bybit to the wallet, where there was some already.
  expect(split("50", "180")).toEqual(["230", "2300", "1200", null]);
});

it("a difference that is not the wallet's is told", () => {
  // 100 of the 200 are nowhere: 130 × 6 = 780.
  expect(split("100", "30")).toEqual(["130", "1300", "780", "200"]);
  // 50 on Bybit came without a trade: 250 × 6 = 1500.
  expect(split("250", "30")).toEqual(["280", "2800", "1500", "200"]);
});

it("the price is not made of the difference between what is held and owed", () => {
  // Two sources: 3010 and 2990. Held 1, owed 0.99: 49.9 dollars, not 4990 a coin.
  const of = snapshot("49.9", position("ETH", "1", "3010"), position("ETH", "-0.99", "2990"));
  const said = first(of);
  expect([said?.qty, said?.value]).toEqual(["0.01", "49.9"]);
  // (3010 + 2960.1) / 1.99.
  expect(said?.price).toMatch(/^3000\.0502/);
});
