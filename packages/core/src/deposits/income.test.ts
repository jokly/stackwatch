import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import { barIncome, incomeDeposits } from "./income.ts";

const EARN = { accountId: "bybit-earn", protocol: "Flexible Savings", asset: "USDT" };
const FEED = { accountId: EARN.accountId, protocol: EARN.protocol, daily: true, syncedTo: null };
const AAVE = { accountId: "evm:0x1", protocol: "Aave", asset: "USDC" };
const SKY = { accountId: "evm:0x1", protocol: "Sky", asset: "sUSDS" };
const brought = (usd: string, days = 1) => ({
  days,
  incomeUsd: decimal(usd),
  capitalDaysUsd: null,
});

it("splits a day into an exchange's interest and what the rest grew, a loss of a protocol too", () => {
  const bar = barIncome(
    [
      { deposit: EARN, brought: brought("2.48") },
      { deposit: AAVE, brought: brought("1.75") },
      { deposit: SKY, brought: brought("-0.25") },
    ],
    [FEED],
  );
  expect(bar.usd?.toFixed()).toBe("3.98");
  expect(bar.paidUsd.toFixed()).toBe("2.48");
  expect(bar.grownUsd.toFixed()).toBe("1.5");
  expect(bar.untold).toEqual([]);
});

it("names what it cannot tell, and is null with nothing told", () => {
  expect(
    barIncome(
      [
        { deposit: EARN, brought: brought("1") },
        { deposit: AAVE, brought: null },
      ],
      [FEED],
    ),
  ).toMatchObject({ untold: [AAVE] });
  expect(barIncome([{ deposit: AAVE, brought: null }], []).usd).toBeNull();
  expect(barIncome([], []).usd?.toFixed()).toBe("0");
});

const accountsOf = (...ids: string[]) => ids.map((accountId) => ({ accountId, stale: false }));

it("a deposit in an exchange that is disconnected is not told of, nor waited for", () => {
  const paid = { ...EARN, product: null, qty: decimal("1"), principal: decimal("100"), at: 5 };
  const found = (accounts: { accountId: string; stale: boolean }[] | null) =>
    incomeDeposits({
      period: { from: 0, to: 10, dated: false },
      ends: { first: { takenAt: 0, positions: [] }, last: { takenAt: 9, positions: [], accounts } },
      held: [],
      payouts: [paid],
      feeds: [FEED],
      transfers: [],
    }).deposits.length;
  expect(found(accountsOf("bybit", "bybit-earn"))).toBe(1);
  expect(found(accountsOf("other"))).toBe(0);
  // Of before the accounts were written down.
  expect(found(null)).toBe(1);
});
