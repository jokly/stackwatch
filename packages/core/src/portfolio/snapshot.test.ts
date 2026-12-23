import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import type { Position } from "./position.ts";
import { exchangePrice, takeSnapshot } from "./snapshot.ts";

const position = (accountId: string, asset: string, valueUsd: string | null): Position => ({
  accountId,
  asset,
  type: valueUsd?.startsWith("-") ? "loan" : "wallet",
  protocol: null,
  qty: decimal("1"),
  priceUsd: null,
  valueUsd: valueUsd === null ? null : decimal(valueUsd),
  stale: false,
});

it("a loan is taken off the total, a coin without a price is not in it", () => {
  const positions = [
    position("bybit", "BTC", "1000.5"),
    position("bybit", "USDT", "-200.25"),
    position("bybit", "GIFT", null),
  ];
  const snapshot = takeSnapshot([{ accountId: "bybit", positions }], null, 5);
  // 1000.5 − 200.25.
  expect(snapshot?.totalUsd.toFixed()).toBe("800.25");
  expect(snapshot?.status).toBe("ok");
  expect(snapshot?.positions).toHaveLength(3);
});

it("an account that could not be read keeps what it had, the others are new", () => {
  const before = takeSnapshot(
    [
      { accountId: "bybit", positions: [position("bybit", "BTC", "1000")] },
      { accountId: "wallet", positions: [position("wallet", "USDC", "70")] },
    ],
    null,
    5,
  );
  const after = takeSnapshot(
    [
      { accountId: "bybit", positions: null },
      { accountId: "wallet", positions: [position("wallet", "USDC", "50")] },
    ],
    before,
    6,
  );
  expect(after?.positions.map((p) => [p.asset, p.valueUsd?.toFixed(), p.stale])).toEqual([
    ["BTC", "1000", true],
    ["USDC", "50", false],
  ]);
  expect(after?.totalUsd.toFixed()).toBe("1050");
  expect(after?.status).toBe("partial");
});

it("there is no first snapshot without a source: it would pass for the whole portfolio", () => {
  const readings = [
    { accountId: "bybit", positions: null },
    { accountId: "manual:okx", positions: [position("manual:okx", "USDT", "50")] },
  ];
  expect(takeSnapshot(readings, null, 5)).toBeNull();
});

it("a first snapshot may be without an optional account, but it is partial", () => {
  const readings = [
    { accountId: "bybit", positions: [position("bybit", "BTC", "1000")] },
    { accountId: "bybit-earn", positions: null, optional: true },
  ];
  const snapshot = takeSnapshot(readings, null, 5);
  expect(snapshot?.status).toBe("partial");
  expect(snapshot?.totalUsd.toFixed()).toBe("1000");
});

const read = (accountId: string, positions: Position[] | null) => ({
  accountId,
  positions,
  optional: true,
});

it("tells an account with nothing in it from one that has never answered", () => {
  const known = { accountId: "evm:empty", stale: false };
  const before = takeSnapshot([read("evm:empty", []), read("evm:new", null)], null, 5);
  expect(before?.accounts).toEqual([known]);
  const after = takeSnapshot([read("evm:empty", null), read("evm:new", null)], before, 6);
  expect(after?.accounts).toEqual([{ ...known, stale: true }]);
});

it("the exchanges are read when each of them has answered, its Earn too", () => {
  const taken = (bybit: Position[] | null, earn: Position[] | null) =>
    takeSnapshot(
      [
        { ...read("bybit", bybit), exchange: true },
        { ...read("bybit-earn", earn), exchange: true },
        read("evm:0x1", null),
      ],
      null,
      5,
    )?.exchangesRead;
  expect([taken([], []), taken(null, []), taken([], null)]).toEqual([true, false, false]);
  // Nobody has coins on an exchange that is not there.
  expect(takeSnapshot([read("evm:0x1", [])], null, 5)?.exchangesRead).toBe(true);
});

it("there is no first snapshot of nothing at all, and after one there is", () => {
  expect(takeSnapshot([], null, 5)).toBeNull();
  // The only wallet did not answer: zero would be the start of the chart.
  expect(takeSnapshot([{ ...read("evm:0x1", null), optional: true }], null, 5)).toBeNull();
  const before = takeSnapshot([read("bybit", [position("bybit", "BTC", "1000")])], null, 5);
  expect(takeSnapshot([], before, 6)?.totalUsd.toFixed()).toBe("0");
});

const bitcoin = (accountId: string, priceUsd: string, valueUsd: string) => ({
  ...position(accountId, "BTC", valueUsd),
  priceUsd: decimal(priceUsd),
});
it("the price of a coin is of the first exchange that has enough of it", () => {
  const snapshot = takeSnapshot(
    [read("one", [bitcoin("one", "90", "0.000001")]), read("two", [bitcoin("two", "100", "5000")])],
    null,
    5,
  );
  if (!snapshot) throw new Error("There is no snapshot");
  expect(exchangePrice(snapshot, ["one", "two"], "BTC")?.toFixed()).toBe("100");
  expect(exchangePrice(snapshot, ["one"], "BTC")).toBeNull();
});
