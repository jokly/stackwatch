import { expect, it } from "vitest";
import { assetCosts } from "./cost.ts";
import { decimal } from "../common/decimal.ts";
import { manualTrade, type TradeEntry } from "./manualTrade.ts";
import { Refusal } from "../common/refusal.ts";

const NOW = Date.UTC(2026, 11, 16, 12);
const ENTRY: TradeEntry = {
  asset: "ETH",
  side: "buy",
  qty: decimal("1.25"),
  priceUsd: decimal("80"),
  fee: decimal("0.25"),
  feeIn: "coin",
  at: NOW,
};

/** The names of what is wrong, or none. */
function faultsOf(change: Partial<TradeEntry>, listing: "listed" | "unlisted" = "listed") {
  try {
    manualTrade({ ...ENTRY, ...change }, listing, NOW);
    return [];
  } catch (error) {
    if (error instanceof Refusal) return Object.keys(error.faults);
    throw error;
  }
}
const costOf = (entry: TradeEntry) => {
  const trade = manualTrade(entry, "listed", NOW);
  const [cost] = assetCosts([trade]);
  return [trade.feeAsset, trade.feeUsd, cost?.qty, cost?.averagePriceUsd].map(String);
};

it("a fee makes the purchase dearer, whether it is paid in the coin or in dollars", () => {
  // 1.25 − 0.25 = 1 ETH for 1.25 × 80 = 100 USD.
  expect(costOf(ENTRY)).toEqual(["ETH", "20", "1", "100"]);
  // 1.25 ETH for 100 + 5 USD: 84 each.
  expect(costOf({ ...ENTRY, fee: decimal("5"), feeIn: "usd" })).toEqual([
    "USDT",
    "5",
    "1.25",
    "84",
  ]);
});

it("names every wrong value at once", () => {
  expect(faultsOf({})).toEqual([]);
  const nothing = decimal("0");
  expect(faultsOf({ qty: nothing, priceUsd: nothing, at: NOW + 1 }, "unlisted")).toEqual([
    "asset",
    "qty",
    "priceUsd",
    "at",
  ]);
});

it("a fee in the coin leaves something of the purchase, one in dollars may be any", () => {
  expect(faultsOf({ fee: decimal("1.25") })).toEqual(["fee"]);
  expect(faultsOf({ fee: decimal("1.25"), feeIn: "usd" })).toEqual([]);
});

it("there are no trades of what coins are paid for with, nor before there were coins", () => {
  expect(faultsOf({ asset: "USDT" })).toEqual(["asset"]);
  expect(faultsOf({ asset: "USDC" })).toEqual(["asset"]);
  expect(faultsOf({ at: Date.UTC(206, 11, 15) })).toEqual(["at"]);
});
