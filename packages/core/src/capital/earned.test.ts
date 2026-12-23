import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import { earnedBetween, gainOf, gainParts } from "./earned.ts";
import type { TotalPnl } from "../portfolio/pnl.ts";
import type { Snapshot } from "../portfolio/snapshot.ts";

const of = (usd: string | null) => (usd === null ? null : decimal(usd));
const gain = (coins: string | null, stables: string | null, start: string) => {
  const snapshot: Snapshot = {
    takenAt: 0,
    status: "ok",
    totalUsd: decimal(start),
    positions: [],
    accounts: null,
    exchangesRead: true,
  };
  const { usd, ratio } = gainOf({ coinsUsd: of(coins), stablesUsd: of(stables) }, snapshot);
  return [usd?.toFixed() ?? null, ratio?.toFixed() ?? null];
};

it("the gain is of the coins and the deposits, its percent of what there was", () => {
  expect(gain("-60", "10", "1000")).toEqual(["-50", "-0.05"]);
});

it("from nothing or from a debt there is no percent", () => {
  expect(gain("50", "0", "0")).toEqual(["50", null]);
  expect(gain("50", "0", "-300")).toEqual(["50", null]);
});

it("one part alone does not pass for the whole", () => {
  expect(gain("50", null, "1000")).toEqual([null, null]);
  expect(gain(null, "5", "1000")).toEqual([null, null]);
});

const pnl = (usd: string, ...unpriced: string[]): TotalPnl => ({
  totalUsd: decimal(usd),
  realizedUsd: decimal("0"),
  unrealizedUsd: decimal(usd),
  investedUsd: decimal("0"),
  unpriced,
  differing: [],
  coins: [],
});
const coins = (before: TotalPnl | null, after: TotalPnl) =>
  earnedBetween(before, after, []).coinsUsd?.toFixed() ?? null;

it("a coin with a price at one end only makes the coins unknown, one with none at both does not", () => {
  expect(coins(pnl("5100"), pnl("100", "OLD"))).toBeNull();
  expect(coins(pnl("100", "OLD"), pnl("5100"))).toBeNull();
  // Bought in between.
  expect(coins(null, pnl("100", "NEW"))).toBeNull();
  expect(coins(pnl("100", "OLD"), pnl("150", "NEW"))).toBeNull();
  expect(coins(pnl("100", "A", "B"), pnl("150", "B", "A"))).toBe("50");
});

/** Of each coin: its realized and its unrealized PnL. */
const ofCoins = (pnls: Record<string, [string, string | null]>): TotalPnl => ({
  ...pnl("0"),
  coins: Object.entries(pnls).map(([asset, [realized, unrealized]]) => ({
    asset,
    realizedUsd: decimal(realized),
    unrealizedUsd: of(unrealized),
  })),
});
const deposit = (asset: string, protocol: string, accountId = "bybit") => ({
  asset,
  protocol,
  accountId,
});

it("each coin and deposit is told apart, the largest move first, of the deposits those known", () => {
  const before = ofCoins({ BTC: ["10", "100"], ETH: ["0", "50"], GIFT: ["5", null] });
  // ETH is sold, SOL bought, GIFT has no price at either end.
  const after = ofCoins({
    BTC: ["10", "70"],
    ETH: ["60", null],
    GIFT: ["5", null],
    SOL: ["0", "-3"],
  });
  const yields = [
    { deposit: deposit("USDC", "Aave", "evm:0x1"), brought: income("1.5") },
    { deposit: deposit("USDC", "Aave", "evm:0x2"), brought: income("0.5") },
    { deposit: deposit("USDT", "Flexible Savings"), brought: null },
    // Under half a cent, which would show as $0.00, is left out.
    { deposit: deposit("DAI", "Spark"), brought: income("0.0049") },
    { deposit: deposit("USDT", "Morpho"), brought: income("-0.005") },
  ];
  const parts = gainParts(before, after, yields).map(({ asset, protocol, usd }) => [
    asset,
    protocol,
    usd.toFixed(),
  ]);
  expect(parts).toEqual([
    ["BTC", null, "-30"],
    ["ETH", null, "10"],
    ["SOL", null, "-3"],
    ["USDC", "Aave", "2"],
    ["USDT", "Morpho", "-0.005"],
  ]);
});

const income = (usd: string) => ({ days: 1, incomeUsd: decimal(usd), capitalDaysUsd: null });
