import { AssetPrices, Assets } from "@stackwatch/contract/assets";
import { Capital } from "@stackwatch/contract/capital";
import {
  Portfolio,
  PortfolioHistory,
  PortfolioPerformance,
  PortfolioSums,
} from "@stackwatch/contract/portfolio";
import { Stables } from "@stackwatch/contract/stables";
import { Status } from "@stackwatch/contract/status";
import { Transfers } from "@stackwatch/contract/transfers";
import { createExecutionContext, reset, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, expect, it, vi } from "vitest";
import demo from "./index.ts";

const network = globalThis.fetch;
afterEach(() => {
  vi.useRealTimers();
  globalThis.fetch = network;
});

const NO_DOUBTS = {
  tradesLoading: false,
  unpriced: [],
  differing: [],
  startPartial: false,
  interestLate: false,
  untold: [],
};
const NO_CAPITAL_DOUBTS = {
  before: null,
  tradesLoading: false,
  untold: [],
  unpriced: [],
  differing: [],
  notEntered: [],
  appeared: [],
  gone: [],
};

const APY = new Map([
  ["Aave", 0.044],
  ["Morpho", 0.061],
  ["Sky", 0.045],
  // 5.2%, with the interest on interest.
  ["Flexible Savings", 0.0534],
]);

const HOUR = 3_600_000;
// A Monday, the first minute of a month: the day, the week and the month have nothing of their own yet.
const NOW = Date.parse("2027-03-01T00:00:00Z");

async function api(path: string, body?: object): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await demo.fetch(
    new Request(`https://stackwatch.test/api/${path}`, {
      headers: { Origin: "https://stackwatch.test", "Content-Type": "application/json" },
      ...(body && { method: "POST", body: JSON.stringify(body) }),
    }),
    env,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
}
const read = async (path: string): Promise<unknown> => (await api(path)).json();

it("the demo has all of its screens and no warning", async () => {
  // The demo applies the migrations itself.
  await reset();
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });

  const { portfolio } = Portfolio.parse(await read("portfolio"));
  for (const earned of Object.values(portfolio?.earned ?? {}))
    expect(earned).toMatchObject({ usd: expect.any(String), doubts: NO_DOUBTS });
  expect(portfolio?.pnl).toMatchObject({ unpriced: [], differing: [] });
  // No account owes anything: the person never spent more than there was.
  expect(portfolio?.byAccount.map(({ account, loan }) => [account.name, loan])).toEqual([
    ["Main wallet", false],
    ["Bybit", false],
    ["Bybit Earn", false],
    ["Cold wallet", false],
  ]);
  const { assets } = Assets.parse(await read("assets"));
  expect(assets.filter(({ tradesQty, stale }) => tradesQty !== null || stale)).toEqual([]);

  // Of the exchange, and of what is off it; the buys of the demo are on the candles of their days.
  const eth = AssetPrices.parse(await read("assets/ETH/prices?period=All")).points;
  expect(eth.flatMap(({ trades }) => trades.map(({ side }) => side))).toHaveLength(8);
  const dollar = AssetPrices.parse(await read("assets/sUSDS/prices?period=1M")).points;
  expect(dollar.map(({ candle }) => candle)).toEqual(Array.from({ length: 180 }, () => null));

  const { points } = PortfolioHistory.parse(await read("portfolio/history?period=All"));
  expect(points.length).toBeGreaterThan(50);
  expect(points.filter(({ status }) => status !== "ok")).toEqual([]);

  const { stables } = Stables.parse(await read("stables?period=1M"));
  expect(stables?.deposits.length).toBe(4);
  for (const { protocol, income } of stables?.deposits ?? [])
    expect(Number(income?.apy)).toBeCloseTo(APY.get(protocol) ?? 0, 3);
  // Closed long ago: 3.9% while it was there.
  const { stables: ever } = Stables.parse(await read("stables?period=All"));
  const closed = ever?.deposits.find(({ protocol }) => protocol === "Compound");
  expect(Number(closed?.income?.apy)).toBeCloseTo(0.039, 3);
  expect(Transfers.parse(await read("transfers")).unmatched).toEqual([]);

  const { records } = Capital.parse(await read("capital"));
  expect(records.length).toBeGreaterThan(12);
  for (const { change } of records.slice(0, -1))
    expect(change).toMatchObject({ savedUsd: expect.any(String), doubts: NO_CAPITAL_DOUBTS });

  const { sources } = Status.parse(await read("status"));
  expect(sources.map(({ name, error }) => [name, error])).toEqual([
    ["Bybit", null],
    ["Prices", null],
    ["Zerion", null],
  ]);

  // Left open for a day: what the cron would have done is there, once, whoever asks first.
  vi.setSystemTime(NOW + 28 * HOUR);
  await Promise.all([read("portfolio"), read("status"), read("stables?period=1W")]);
  const after = PortfolioHistory.parse(await read("portfolio/history?period=1W")).points;
  expect(after.map(({ takenAt }) => takenAt).filter((at) => at > NOW)).toEqual(
    Array.from({ length: 28 }, (_, hour) => NOW + hour * HOUR + 5 * 60_000),
  );
  expect(Portfolio.parse(await read("portfolio")).portfolio?.historyComplete).toBe(true);
  const week = Stables.parse(await read("stables?period=1W")).stables;
  expect(week?.deposits.filter(({ income }) => income === null)).toEqual([]);

  // A trade of the past takes away the sums of all the charts after it.
  const trade = { asset: "ADA", side: "buy", qty: "10", priceUsd: "0.6", fee: "0", feeIn: "usd" };
  expect((await api("trades", { ...trade, at: NOW - 90 * 24 * HOUR })).status).toBeLessThan(300);
  const sums = PortfolioSums.parse(await read("portfolio/sums?period=All")).points;
  expect(sums.filter(({ pnl }) => pnl === null)).toEqual([]);
  const performance = PortfolioPerformance.parse(await read("portfolio/performance?period=All"));
  expect(performance.counting).toBe(false);
  // Six hundred syncs.
}, 30_000);
