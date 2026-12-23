import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import { Refusal } from "../common/refusal.ts";
import { checkTransfer, type Transfer } from "./transfer.ts";

const NOW = Date.UTC(2026, 11, 16);
const AAVE = { accountId: "wallet", protocol: "Aave", asset: "USDC" };
const FLEXIBLE = { accountId: "bybit-earn", protocol: "Flexible Savings", asset: "USDT" };
const FEED = { accountId: "bybit-earn", protocol: "Flexible Savings", daily: true, syncedTo: null };

function faults(change: Partial<Transfer>) {
  const transfer = { ...AAVE, direction: "in", qty: decimal("5"), at: NOW, ...change } as const;
  try {
    checkTransfer(transfer, [AAVE, FLEXIBLE], [FEED], NOW);
    return {};
  } catch (error) {
    if (error instanceof Refusal) return error.faults;
    throw error;
  }
}

it("is of a deposit there has been, above zero and not in the future", () => {
  expect(faults({})).toEqual({});
  expect(faults({ protocol: "Morpho", qty: decimal("0"), at: NOW + 1 })).toEqual({
    deposit: "There has been no such deposit in the snapshots",
    qty: "Enter an amount above zero",
    at: "This time has not come yet",
  });
});

it("is not of a deposit in an exchange: its interest is known without it", () => {
  expect(faults(FLEXIBLE)).toEqual({
    deposit: "The exchange tells the income of this deposit itself",
  });
});
