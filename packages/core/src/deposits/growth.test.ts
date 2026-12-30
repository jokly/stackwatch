import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import { type DepositsAt, growthYield } from "./growth.ts";
import type { Position } from "../portfolio/position.ts";
import type { Transfer } from "./transfer.ts";

const DAY = 24 * 3_600_000;
const START = Date.UTC(2026, 11, 1);
const AAVE = { accountId: "wallet", protocol: "Aave", asset: "USDC" };
const SKY = { accountId: "wallet", protocol: "Sky", asset: "sUSDS" };

const usdc = (qty: string, price = "1"): Position => ({
  ...AAVE,
  type: "deposit",
  qty: decimal(qty),
  priceUsd: decimal(price),
  valueUsd: decimal(qty).times(decimal(price)),
  stale: false,
});
const susds = (qty: string, price: string, rate: string | null = null): Position => ({
  ...usdc(qty, price),
  rate: rate === null ? null : decimal(rate),
  asset: "sUSDS",
  type: "wallet",
  protocol: null,
});
const on = (day: number, ...positions: Position[]): DepositsAt => ({
  takenAt: START + day * DAY,
  positions,
});
const move = (day: number, direction: "in" | "out", qty: string, deposit = AAVE): Transfer => ({
  ...deposit,
  direction,
  qty: decimal(qty),
  at: START + day * DAY,
});
const told = (first: DepositsAt, last: DepositsAt, transfers: Transfer[] = [], deposit = AAVE) => {
  const found = growthYield(deposit, { first, last }, transfers);
  return (
    found && [found.days, found.incomeUsd.toFixed(), found.capitalDaysUsd?.toFixed() ?? "none"]
  );
};

it("the income is in the coin, at its last price: a move of the price is no income", () => {
  // 1000 at $1.01, then 1001 at $0.99: 1 USDC, not a loss of 19 dollars.
  // It was earned by 1000.5 on average: 1000.5 × 10 × 0.99.
  expect(told(on(0, usdc("1000", "1.01")), on(10, usdc("1001", "0.99")))).toEqual([
    10,
    "0.99",
    "9904.95",
  ]);
});

it("what was put in or taken out is no income and weighs by its days", () => {
  const transfers = [
    move(4, "in", "500"),
    move(8, "out", "200"),
    // Before the first snapshot it is in it already; in another deposit it is another's.
    move(-1, "in", "900"),
    move(5, "in", "70", { ...AAVE, protocol: "Morpho" }),
  ];
  // 1302 − 1000 − 500 + 200 = 2; 1000 × 10 + 500 × 6 − 200 × 2 + 1 × 10.
  expect(told(on(0, usdc("1000")), on(10, usdc("1302")), transfers)).toEqual([10, "2", "12610"]);
});

it("taken out whole it keeps what it brought, and its capital worked until then", () => {
  // 1003 left on the tenth day: 1000 × 10 + 1.5 × 10, however long ago that was.
  const out = [move(10, "out", "1003")];
  expect(told(on(0, usdc("1000")), on(30), out)).toEqual([30, "3", "10015"]);
  expect(told(on(0, usdc("1000")), on(300), out)).toEqual([300, "3", "10015"]);
  // In two parts, the newest first: 1000 × 10 − 400 × 5 + 1.5 × 10.
  const parts = [move(10, "out", "603"), move(5, "out", "400")];
  expect(told(on(0, usdc("1000")), on(30), parts)).toEqual([30, "3", "8015"]);
});

it("gone with the last withdrawal not written down, it is counted to the end", () => {
  // 1000 × 30 − 500 × 30.
  expect(told(on(0, usdc("1000")), on(30))).toEqual([30, "-1000", "15000"]);
  // Only a part was: 1000 × 30 − 200 × 28 − 400 × 30.
  const part = [move(2, "out", "200")];
  expect(told(on(0, usdc("1000")), on(30), part)).toEqual([30, "-800", "12400"]);
  // 1000 × 30 − 200 × 28 + 100 × 25 − 450 × 30.
  const transfers = [move(2, "out", "200"), move(5, "in", "100")];
  expect(told(on(0, usdc("1000")), on(30), transfers)).toEqual([30, "-900", "13400"]);
});

it("closed and opened again, it is counted to the end", () => {
  // 501 − 1000 + 1003 − 500 = 4; 1000 × 30 − 1003 × 20 + 500 × 10 + 2 × 30.
  const transfers = [move(10, "out", "1003"), move(20, "in", "500")];
  expect(told(on(0, usdc("1000")), on(30, usdc("501")), transfers)).toEqual([30, "4", "15000"]);
});

it("a share grows in price, so it is counted in dollars", () => {
  // 100 sUSDS at 1.08, 54 USDS more for 50 of them, then 150 at 1.09.
  const ends = [on(0, susds("100", "1.08")), on(10, susds("150", "1.09"))] as const;
  // 163.5 − 108 − 54 = 1.5; 108 × 10 + 54 × 5 + 0.75 × 10.
  expect(told(...ends, [move(5, "in", "54", SKY)], SKY)).toEqual([10, "1.5", "1357.5"]);
});

it("a share with a rate at both ends is counted by it, whatever the market does", () => {
  const start = on(0, susds("100", "1.125", "1.12"));
  expect(told(start, on(10, susds("100", "1.12", "1.13")), [], SKY)?.[1]).toBe("1");
  // 50 more for 56, 40 taken out for 45.2: 110 × 1.13 − 112 − 56 + 45.2 = 1.5;
  // 112 × 10 + 56 × 5 − 45.2 × 2 + 0.75 × 10.
  const transfers = [move(5, "in", "56", SKY), move(8, "out", "45.2", SKY)];
  expect(told(start, on(10, susds("110", "1.12", "1.13")), transfers, SKY)).toEqual([
    10,
    "1.5",
    "1317.1",
  ]);
  // Closed: 113 − 112.
  expect(told(start, on(10), [move(9, "out", "113", SKY)], SKY)?.[1]).toBe("1");
});

it("a share without a rate at one end is counted by the market at both", () => {
  const [rated, unrated] = [susds("100", "1.08", "1.12"), susds("100", "1.08")];
  const [later, laterUnrated] = [susds("100", "1.09", "1.13"), susds("100", "1.09")];
  expect(told(on(0, unrated), on(10, later), [], SKY)?.[1]).toBe("1");
  expect(told(on(0, rated), on(10, laterUnrated), [], SKY)?.[1]).toBe("1");
  // Of two parts only one has it: 218 − 216.
  expect(told(on(0, rated, rated), on(10, later, laterUnrated), [], SKY)?.[1]).toBe("2");
});

it("the same deposit on two networks is one, a debt in the same coin is none of it", () => {
  const loan = { ...usdc("-400"), type: "loan" as const };
  const first = on(0, usdc("600"), usdc("400"), loan);
  expect(told(first, on(10, usdc("601"), usdc("401"), loan))?.[1]).toBe("2");
  expect(told(on(0, loan), on(10, usdc("601")))).toBeNull();
});
