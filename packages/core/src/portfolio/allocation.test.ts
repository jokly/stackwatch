import { expect, it } from "vitest";
import {
  byAccount,
  byAsset,
  byKind,
  foldSmall,
  type Part,
  positionsByAccount,
  unpricedAssets,
} from "./allocation.ts";
import { decimal } from "../common/decimal.ts";
import type { Position } from "./position.ts";
import type { Snapshot } from "./snapshot.ts";

const position = (accountId: string, asset: string, value: string | null): Position => ({
  accountId,
  asset,
  type: value?.startsWith("-") ? "loan" : "wallet",
  protocol: null,
  qty: decimal("1"),
  priceUsd: null,
  valueUsd: value === null ? null : decimal(value),
  stale: false,
});
const snapshot = (totalUsd: string, ...positions: Position[]): Snapshot => ({
  takenAt: 1,
  status: "ok",
  accounts: null,
  exchangesRead: true,
  totalUsd: decimal(totalUsd),
  positions,
});
const ACCOUNTS = [
  { id: "bybit", name: "Bybit" },
  { id: "cash", name: "Cash" },
  { id: "empty", name: "Empty" },
];

const text = ({ valueUsd, share }: Part) => [valueUsd.toFixed(), share?.toFixed() ?? null];
const assets = (of: Snapshot) => byAsset(of).map((part) => [part.asset, ...text(part)]);
const accounts = (of: Snapshot) =>
  byAccount(of, ACCOUNTS).map((part) => [
    part.account.name,
    part.loan ? "loan" : "held",
    ...text(part),
  ]);

/** 900 of ETH less 100 owed, 400 USDT here and 100 there less 300 owed: 1000 in all. */
const WITH_LOANS = snapshot(
  "1000",
  position("bybit", "ETH", "900"),
  position("bybit", "ETH", "-100"),
  position("bybit", "USDT", "-300"),
  position("cash", "USDT", "100"),
  position("cash", "SOL", "400"),
);

it("an asset is one part over the accounts, a debt is taken off it", () => {
  expect(assets(WITH_LOANS)).toEqual([
    ["ETH", "800", "0.8"],
    ["USDT", "-200", "-0.2"],
    ["SOL", "400", "0.4"],
  ]);
});

it("puts the assets under 1% into one part, but not a debt, nor one alone", () => {
  const of = snapshot(
    "1000",
    position("bybit", "ETH", "985"),
    position("bybit", "SOL", "10"),
    position("bybit", "GRAM", "9.5"),
    { ...position("bybit", "NYM", "0.5"), stale: true },
    position("bybit", "USDT", "-5"),
  );
  const { large, other } = foldSmall(byAsset(of));
  expect(large.map(({ asset }) => asset)).toEqual(["ETH", "SOL", "USDT"]);
  expect(other && [other.count, other.stale, ...text(other)]).toEqual([2, true, "10", "0.01"]);

  const alone = byAsset(of).filter(({ asset }) => asset !== "NYM");
  expect(foldSmall(alone)).toEqual({ large: alone, other: null });
});

it("what an account owes is a part of its own, an account without anything is none", () => {
  expect(accounts(WITH_LOANS)).toEqual([
    ["Bybit", "held", "900", "0.9"],
    ["Bybit", "loan", "-400", "-0.4"],
    ["Cash", "held", "500", "0.5"],
  ]);
});

it("by kind, dollars in a protocol are deposits, a coin in one is a coin, a debt is apart", () => {
  const deposit = (asset: string, value: string): Position => ({
    ...position("evm:0x1", asset, value),
    type: "deposit",
    protocol: "Aave",
  });
  const of = snapshot(
    "1000",
    position("bybit", "ETH", "900"),
    deposit("ETH", "50"),
    position("bybit", "USDT", "-300"),
    position("cash", "USDT", "150"),
    deposit("USDC", "200"),
  );
  expect(byKind(of).map((part) => [part.kind, ...text(part)])).toEqual([
    ["coins", "950", "0.95"],
    ["idle", "150", "0.15"],
    ["deposits", "200", "0.2"],
    ["debts", "-300", "-0.3"],
  ]);
});

it("a coin without a price is in no part and is named", () => {
  const of = snapshot(
    "10",
    position("bybit", "GIFT", null),
    position("bybit", "SOL", "4"),
    position("cash", "SOL", null),
    position("cash", "USDT", "6"),
  );
  expect(assets(of)).toEqual([
    ["SOL", "4", "0.4"],
    ["USDT", "6", "0.6"],
  ]);
  expect(accounts(of)).toEqual([
    ["Bybit", "held", "4", "0.4"],
    ["Cash", "held", "6", "0.6"],
  ]);
  expect(unpricedAssets(of)).toEqual(["GIFT", "SOL"]);
});

it("a portfolio that owes more than it has gives no shares", () => {
  const of = snapshot("-50", position("bybit", "USDT", "-150"), position("bybit", "ETH", "100"));
  expect(assets(of)).toEqual([
    ["USDT", "-150", null],
    ["ETH", "100", null],
  ]);
});

it("a part is stale when some of its value is carried over", () => {
  const carried = { ...position("bybit", "ETH", "5"), stale: true };
  const of = snapshot("10", carried, position("cash", "ETH", "2"), position("cash", "SOL", "3"));
  expect(byAsset(of).map(({ asset, stale }) => [asset, stale])).toEqual([
    ["ETH", true],
    ["SOL", false],
  ]);
  expect(byAccount(of, ACCOUNTS).map(({ account, stale }) => [account.id, stale])).toEqual([
    ["bybit", true],
    ["cash", false],
  ]);
});

it("an account has its positions one by one, a debt apart from what is held", () => {
  const of = snapshot(
    "1000",
    position("bybit", "ETH", "900"),
    position("bybit", "ETH", "-100"),
    position("cash", "GIFT", null),
    position("cash", "USDT", "200"),
  );
  const told = positionsByAccount(of, ACCOUNTS).map(({ account, positions }) => [
    account.name,
    ...positions.map(({ asset, share }) => [asset, share?.toFixed() ?? null]),
  ]);
  expect(told).toEqual([
    ["Bybit", ["ETH", "0.9"], ["ETH", "-0.1"]],
    ["Cash", ["GIFT", null], ["USDT", "0.2"]],
  ]);
});
