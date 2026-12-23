import { expect, it } from "vitest";
import { assetCosts, assetCostsAt, averageSellPrice, periodCosts } from "./cost.ts";
import { decimal } from "../common/decimal.ts";
import { reward, type Trade } from "./trade.ts";

type Numbers = { qty: string; price: string; fee?: string; feeAsset?: string; feeUsd?: string };
const trade = (asset: string, side: Trade["side"], numbers: Numbers): Trade => ({
  asset,
  side,
  qty: decimal(numbers.qty),
  priceUsd: decimal(numbers.price),
  quoteAsset: "USDT",
  feeQty: decimal(numbers.fee ?? "0"),
  feeAsset: numbers.feeAsset ?? "USDT",
  feeUsd: decimal(numbers.feeUsd ?? numbers.fee ?? "0"),
  at: 0,
});
const buy = (numbers: Numbers) => trade("ETH", "buy", numbers);
const sell = (numbers: Numbers) => trade("ETH", "sell", numbers);

const at = (time: number, made: Trade): Trade => ({ ...made, at: time });

/** One coin's result as text: what a person checks on paper. */
function eth(...trades: Trade[]) {
  const [cost] = assetCosts(trades);
  return [cost?.qty, cost?.averagePriceUsd, cost?.realizedPnlUsd].map((n) => n?.toFixed());
}

// 1.25 × 80 = 100 USD for the 1 ETH that came after the fee.
const FEE_IN_COIN = buy({ qty: "1.25", price: "80", fee: "0.25", feeAsset: "ETH", feeUsd: "20" });
// 196 + 4 = 200 USD for 1 ETH.
const FEE_IN_USDT = buy({ qty: "1", price: "196", fee: "4" });

it("the average price has the fee in it, whatever the fee was paid in", () => {
  expect(eth(FEE_IN_COIN)).toEqual(["1", "100", "0"]);
  expect(eth(FEE_IN_USDT)).toEqual(["1", "200", "0"]);
  // 0.01 MNT at 100 USD = 1 USD on top of 99.
  expect(eth(buy({ qty: "1", price: "99", fee: "0.01", feeAsset: "MNT", feeUsd: "1" }))).toEqual([
    "1",
    "100",
    "0",
  ]);
});

it("a second buy moves the average, a sale keeps it and fixes the gain", () => {
  // (100 + 200) / 2 = 150; then 0.5 × (200 − 150) − 2 = 23.
  expect(eth(FEE_IN_COIN, FEE_IN_USDT, sell({ qty: "0.5", price: "200", fee: "2" }))).toEqual([
    "1.5",
    "150",
    "23",
  ]);
});

it("what was sold above what was bought is out of the gain, with its part of the fee", () => {
  // 1 of the 4 sold was bought: (130 − 100) × 1 − 8 × 1/4 = 28.
  expect(eth(FEE_IN_COIN, sell({ qty: "4", price: "130", fee: "8" }))).toEqual(["0", "100", "28"]);
});

it("after everything is sold the average starts again", () => {
  expect(
    eth(FEE_IN_COIN, sell({ qty: "1", price: "100" }), buy({ qty: "2", price: "70" })),
  ).toEqual(["2", "70", "0"]);
});

it("a reward is bought at zero: it lowers the average, and what it sells for is gain", () => {
  // (200 + 0) / 2 = 100; then 1.5 × (150 − 100) = 75.
  const came = reward({ asset: "ETH", qty: decimal("1"), at: 0 });
  expect(eth(FEE_IN_USDT, came, sell({ qty: "1.5", price: "150" }))).toEqual(["0.5", "100", "75"]);
});

it("a reward to what is sold down to crumbs lets their cost go: it is not written off", () => {
  // 0.01 left at 100, a dollar; 0.009 more sold leaves 0.001, 10 cents. 0.5 come: all at zero.
  const came = reward({ asset: "ETH", qty: decimal("0.5"), at: 0 });
  const sold = sell({ qty: "0.009", price: "100" });
  expect(eth(buy({ qty: "0.01", price: "100" }), sold, came)).toEqual(["0.501", "0", "0"]);
});

it("a coin that was only sold has no average and no gain", () => {
  expect(eth(sell({ qty: "1", price: "100" }))).toEqual(["0", undefined, "0"]);
});

it("a purchase the fee took whole leaves the next ones right", () => {
  const dust = buy({ qty: "0.001", price: "80", fee: "0.001", feeAsset: "ETH", feeUsd: "0.08" });
  expect(eth(dust, FEE_IN_COIN)).toEqual(["1", "100", "0"]);
});

it("coins do not mix", () => {
  const costs = assetCosts([FEE_IN_COIN, trade("SOL", "buy", { qty: "3", price: "10" })]);
  expect(costs.map((cost) => [cost.asset, cost.averagePriceUsd?.toFixed()])).toEqual([
    ["ETH", "100"],
    ["SOL", "10"],
  ]);
});

it("a period has the gain of its own sells, at the average of all the buys before", () => {
  const trades = [
    at(1, FEE_IN_COIN),
    at(2, sell({ qty: "0.5", price: "120" })),
    at(5, sell({ qty: "0.25", price: "140" })),
    at(8, sell({ qty: "0.25", price: "60" })),
  ];
  // 0.5 × 20 = 10, then 0.25 × 40 = 10, then 0.25 × −40 = −10.
  const inPeriod = (from: number, to: number) =>
    periodCosts(trades, { from, to }).map((cost) => [
      cost.realizedInPeriodUsd.toFixed(),
      cost.realizedPnlUsd.toFixed(),
    ]);
  expect(inPeriod(0, 9)).toEqual([["10", "10"]]);
  expect(inPeriod(5, 8)).toEqual([["10", "10"]]);
  expect(inPeriod(3, 9)).toEqual([["0", "10"]]);
  expect(inPeriod(8, 9)).toEqual([["-10", "10"]]);
  expect(inPeriod(9, 10)).toEqual([["0", "10"]]);
});

it("the costs at several times are each of the trades by then", () => {
  const trades = [at(1, FEE_IN_COIN), at(2, sell({ qty: "0.5", price: "120" }))];
  const gains = assetCostsAt(trades, [0, 1, 2, 9]).map((costs) =>
    costs.map(({ qty, realizedPnlUsd }) => [qty.toFixed(), realizedPnlUsd.toFixed()]),
  );
  expect(gains).toEqual([[], [["1", "0"]], [["0.5", "10"]], [["0.5", "10"]]]);
});

it("the average sell price is of the sells by their quantity, the fee taken off", () => {
  const sells = [sell({ qty: "1", price: "200", fee: "2" }), sell({ qty: "3", price: "100" })];
  const others = [FEE_IN_USDT, reward({ asset: "ETH", qty: decimal("1"), at: 0 })];
  // (200 + 3 × 100 − 2) / 4.
  expect(averageSellPrice([...others, ...sells])?.toFixed()).toBe("124.5");
  expect(averageSellPrice(others)).toBeNull();
});
