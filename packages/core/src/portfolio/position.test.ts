import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import { type Balance, depositPositions, needsPrices, positionsOf, pricedBy } from "./position.ts";

const balance = (asset: string, qty: string, valueUsd: string | null): Balance => ({
  asset,
  qty: decimal(qty),
  valueUsd: valueUsd === null ? null : decimal(valueUsd),
});

/** Type, quantity, price and value of each position, as text. */
function positions(balances: Balance[], prices: Record<string, string> = {}) {
  const lookup = (asset: string) => (prices[asset] ? decimal(prices[asset]) : null);
  return positionsOf("bybit", balances, lookup).map(({ asset, type, qty, priceUsd, valueUsd }) =>
    [asset, type, ...[qty, priceUsd, valueUsd].map((n) => n?.toFixed() ?? "none")].join(" "),
  );
}

it("a price is the value over the quantity, the value stays to the last digit", () => {
  // 10 / 3, not 3 × 3.333333333333333333.
  expect(positions([balance("SOL", "3", "10")])).toEqual(["SOL wallet 3 3.333333333333333333 10"]);
});

it("a debt is a loan below zero at the coin's own price", () => {
  // −500 / −400 = 1.25.
  expect(positions([balance("XRP", "-400", "-500")])).toEqual(["XRP loan -400 1.25 -500"]);
});

it("a coin in two wallets is one position at one price", () => {
  // 6000 / 2 = 3000, then 0.5 × 3000 more. The other price is not asked for.
  const balances = [balance("ETH", "2", "6000"), balance("ETH", "0.5", null)];
  expect(needsPrices(balances)).toBe(false);
  expect(positions(balances, { ETH: "9999" })).toEqual(["ETH wallet 2.5 3000 7500"]);
});

it("what one wallet owes and another has are two positions", () => {
  const balances = [balance("ETH", "-1", "-3000"), balance("ETH", "0.5", null)];
  expect(positions(balances)).toEqual(["ETH wallet 0.5 3000 1500", "ETH loan -1 3000 -3000"]);
});

it("a coin that came without a value takes the market's price, USDT is a dollar", () => {
  expect(needsPrices([balance("USDT", "250.5", null)])).toBe(false);
  expect(needsPrices([balance("TON", "4", null)])).toBe(true);
  expect(
    positions([balance("USDT", "250.5", null), balance("TON", "4", null)], {
      USDT: "0.97",
      TON: "2.5",
    }),
  ).toEqual(["USDT wallet 250.5 1 250.5", "TON wallet 4 2.5 10"]);
});

it("USDT the exchange has valued keeps that value", () => {
  // 999.5 / 1000.
  expect(positions([balance("USDT", "1000", "999.5")])).toEqual(["USDT wallet 1000 0.9995 999.5"]);
});

it("crumbs in one wallet do not set the price of what is in another", () => {
  // Of 0.00001234 × 0.001 eight digits leave 0.00000001: as a price, a fifth too low.
  const balances = [balance("PEPE", "0.001", "0.00000001"), balance("PEPE", "1000000", null)];
  expect(needsPrices(balances)).toBe(true);
  expect(positions(balances, { PEPE: "0.00001234" })).toEqual([
    "PEPE wallet 1000000.001 0.00001234 12.34000001",
  ]);
});

it("a coin nobody has a price for stays, without a value", () => {
  // Bybit values at zero what it has no price for.
  expect(positions([balance("AIRDROP", "77", "0"), balance("GIFT", "5", null)])).toEqual([
    "AIRDROP wallet 77 none none",
    "GIFT wallet 5 none none",
  ]);
});

it("an empty balance is not a position and needs no price", () => {
  const balances = [balance("BTC", "0", "0"), balance("ADA", "0", null)];
  expect(needsPrices(balances)).toBe(false);
  expect(positions(balances)).toEqual([]);
});

it("a coin put into two products of a protocol is one deposit, without a price it has no value", () => {
  const deposits = [
    { protocol: "Savings", asset: "SOL", qty: decimal("2") },
    { protocol: "Savings", asset: "SOL", qty: decimal("3") },
    { protocol: "Savings", asset: "USDT", qty: decimal("50") },
    { protocol: "Savings", asset: "ADA", qty: decimal("0") },
    { protocol: "On-chain", asset: "GIFT", qty: decimal("7") },
  ];
  expect(
    depositPositions("earn", deposits, (asset) => (asset === "SOL" ? decimal("100") : null)).map(
      (one) => [
        one.protocol,
        one.asset,
        one.type,
        one.qty.toFixed(),
        one.valueUsd?.toFixed() ?? null,
      ],
    ),
  ).toEqual([
    ["Savings", "SOL", "deposit", "5", "500"],
    ["Savings", "USDT", "deposit", "50", "50"],
    ["On-chain", "GIFT", "deposit", "7", null],
  ]);
});

/** BOGUS at zero, ECHOX not come and nothing to carry, ETH and GIFT not of this source. */
const other = (asset: string) =>
  asset === "BOGUS"
    ? { priceUsd: decimal("0"), stale: false }
    : asset === "ECHOX"
      ? { priceUsd: null, stale: true }
      : asset === "ETH"
        ? { priceUsd: decimal("9999"), stale: false }
        : null;

it("another source prices only what the first had no price for, a zero too", () => {
  const balances = ["BOGUS", "ECHOX", "GIFT"].map((asset) => balance(asset, "100", null));
  const told = positionsOf("bybit", [balance("ETH", "2", "6000"), ...balances], () => null);
  expect(
    pricedBy(told, other).map(({ asset, priceUsd, valueUsd, stale }) =>
      [asset, priceUsd?.toFixed() ?? "none", valueUsd?.toFixed() ?? "none", stale].join(" "),
    ),
  ).toEqual([
    "ETH 3000 6000 false",
    "BOGUS 0 0 false",
    "ECHOX none none true",
    "GIFT none none false",
  ]);
});
