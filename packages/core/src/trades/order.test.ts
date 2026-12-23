import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import { ordersOf, type StoredTrade } from "./order.ts";

type Change = Partial<Pick<StoredTrade, "at" | "feeAsset" | "orderId" | "source">>;
const execution = (
  id: number,
  [qty, price, fee, feeUsd]: [string, string, string, string],
  change: Change = {},
): StoredTrade => ({
  id,
  source: "bybit",
  orderId: "a",
  asset: "SOL",
  side: "buy",
  qty: decimal(qty),
  priceUsd: decimal(price),
  quoteAsset: "USDT",
  feeQty: decimal(fee),
  feeAsset: "SOL",
  feeUsd: decimal(feeUsd),
  at: id,
  ...change,
});
const shown = (trades: StoredTrade[]) =>
  ordersOf(trades).map((order) => ({
    id: order.id,
    at: order.at,
    qty: order.qty.toFixed(),
    price: order.priceUsd.toFixed(),
    value: order.valueUsd.toFixed(),
    fee: order.feeQty && `${order.feeQty.toFixed()} ${order.feeAsset}`,
    feeUsd: order.feeUsd.toFixed(),
    executions: order.executions,
  }));

it("adds up the executions of an order: the price by quantity, the time of the last", () => {
  const trades = [
    execution(9, ["0.5", "104", "0.0005", "0.052"], { at: 30 }),
    execution(8, ["0.3", "120", "0.0003", "0.036"], { at: 20 }),
    execution(7, ["1.2", "100", "0.0012", "0.12"], { at: 10 }),
  ];
  // 52 + 36 + 120 = 208 for 2 coins. The plain average of the prices would be 108.
  expect(shown(trades)).toEqual([
    {
      id: 7,
      at: 30,
      qty: "2",
      price: "104",
      value: "208",
      fee: "0.002 SOL",
      feeUsd: "0.208",
      executions: 3,
    },
  ]);
});

it("does not add up fees of different coins, only their dollars", () => {
  const trades = [
    execution(1, ["1", "100", "0.001", "0.1"]),
    execution(2, ["1", "100", "0.02", "1"], { feeAsset: "MNT" }),
  ];
  expect(shown(trades)).toMatchObject([{ fee: null, feeUsd: "1.1" }]);
});

it("an execution without a fee does not make the coins different", () => {
  const trades = [
    execution(1, ["1", "100", "0", "0"], { feeAsset: "USDT" }),
    execution(2, ["1", "100", "0.001", "0.1"]),
  ];
  expect(shown(trades)).toMatchObject([{ fee: "0.001 SOL", feeUsd: "0.1" }]);
});

it("a manual trade is never put together with another, also of the same moment", () => {
  const manual = { orderId: null, source: "manual", at: 5 } as const;
  const trades = [
    execution(2, ["1", "100", "0", "0"], manual),
    execution(1, ["1", "100", "0", "0"], manual),
  ];
  expect(shown(trades)).toMatchObject([
    { id: 2, executions: 1 },
    { id: 1, executions: 1 },
  ]);
});
