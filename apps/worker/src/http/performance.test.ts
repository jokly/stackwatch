import { env } from "cloudflare:workers";
import { Portfolio, PortfolioPerformance } from "@stackwatch/contract/portfolio";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, sync } from "../../test/api.ts";
import { askedFor, bybitAnswers } from "../../test/bybit/fake.ts";
import { loaded, paid, type Row, taken, traded } from "../../test/rows.ts";
import { decimal } from "@stackwatch/core/common/decimal";
import { accounts, coins as listed, payouts, snapshots, transfers } from "../db/schema.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Wednesday. */
const NOW = Date.UTC(2026, 11, 16, 12, 5);
const db = () => drizzle(env.DB);

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  await db()
    .insert(accounts)
    .values({ id: "evm:0x1", type: "evm_wallet", name: "Main", createdAt: 1 });
});
afterEach(() => {
  vi.useRealTimers();
});

const count = () => api("POST", "snapshots/count");
const performance = async (period = "1W") =>
  PortfolioPerformance.parse(
    await (await api("GET", `portfolio/performance?period=${period}`)).json(),
  );
const percent = (ratio: string | null | undefined) =>
  ratio == null ? ratio : decimal(ratio).times(100).toFixed(4);
const priced = (at: number, btcUsd: string, ethUsd: string) =>
  db()
    .update(snapshots)
    .set({ btcUsd: decimal(btcUsd), ethUsd: decimal(ethUsd) })
    .where(eq(snapshots.takenAt, at));
const eth = (qty: string, usd: string): Row => ["bybit", "ETH", qty, usd];
const usdt = (qty: string): Row => ["bybit", "USDT", qty, qty];
const byusdt = (qty: string): Row => ["bybit", "BYUSDT", qty, qty];
const aave = (qty: string): Row => ["evm:0x1", "USDC", qty, qty, "Aave"];

it("comes to what was earned over the 7 days, coins, interest and protocols, day by day", async () => {
  await loaded({ trades: NOW });
  await loaded({ byusdt: NOW });
  await db()
    .insert(payouts)
    .values([paid("2026-12-12", "4"), paid("2026-12-16", "2")]);
  await traded(NOW - 20 * DAY, "buy", "1", "900");
  await taken(NOW - 7 * DAY, [eth("1", "1000"), byusdt("500"), aave("500")]);
  // Hours before the last one of a day are not points.
  await taken(NOW - 4 * DAY - HOUR, [eth("1", "50"), byusdt("504"), aave("500")]);
  await taken(NOW - 4 * DAY, [eth("1", "1200"), byusdt("504"), aave("503")]);
  await taken(NOW, [eth("1", "1100"), byusdt("506"), aave("510")]);
  await count();

  const { points, counting } = await performance();
  expect(counting).toBe(false);
  expect(points.map(({ takenAt }) => takenAt)).toEqual([NOW - 7 * DAY, NOW - 4 * DAY, NOW]);
  // 207 of 2000 and then −91 of 2207: together 116 of 2000. The coins: 200 and −100 of 1000.
  expect(points.map(({ portfolio }) => percent(portfolio))).toEqual([
    "0.0000",
    "10.3500",
    "5.8000",
  ]);
  expect(points.map(({ coins }) => percent(coins))).toEqual(["0.0000", "20.0000", "10.0000"]);
  const { portfolio } = Portfolio.parse(await (await api("GET", "portfolio")).json());
  expect(percent(portfolio?.earned["7d"]?.ratio)).toBe("5.8000");
});

it("is not moved by dollars that came, went into a protocol and into coins", async () => {
  await loaded({ trades: NOW });
  await traded(NOW - 20 * DAY, "buy", "1", "1000");
  await taken(NOW - 3 * DAY, [eth("1", "1000"), usdt("1000")]);
  // 5000 came, 2000 of them into Aave.
  await taken(NOW - 2 * DAY, [eth("1", "1000"), usdt("4000"), aave("2000")]);
  // 1000 more into Aave, written down; ETH for 1000.
  await db()
    .insert(transfers)
    .values({
      accountId: "evm:0x1",
      protocol: "Aave",
      asset: "USDC",
      direction: "in",
      qty: decimal("1000"),
      at: NOW - 1.5 * DAY,
    });
  await traded(NOW - 1.5 * DAY, "buy", "1", "1000");
  await taken(NOW - DAY, [eth("2", "2000"), usdt("2000"), aave("3000")]);
  // 4000 taken out.
  await taken(NOW, [eth("2", "2000"), usdt("500"), aave("500")]);
  await db()
    .insert(transfers)
    .values({
      accountId: "evm:0x1",
      protocol: "Aave",
      asset: "USDC",
      direction: "out",
      qty: decimal("2500"),
      at: NOW - HOUR,
    });
  await count();
  const { points } = await performance();
  expect(points.map(({ portfolio, coins }) => [portfolio, coins])).toEqual([
    ["0", "0"],
    ["0", "0"],
    ["0", "0"],
    ["0", "0"],
  ]);
});

it("compares with BTC and ETH, a point a week past 90 days, up to the last one counted", async () => {
  await loaded({ trades: NOW - HOUR });
  for (const [days, btc] of [
    [100, "80000"],
    // A Sunday and the day before it.
    [10, "88000"],
    [11, "1"],
    [1, "100000"],
  ] as const) {
    await taken(NOW - days * DAY, [usdt("100")]);
    await priced(NOW - days * DAY, btc, "2000");
  }
  // Not loaded up to it, so not counted.
  await taken(NOW, [usdt("100")]);
  await count();
  const { points, counting } = await performance("All");
  expect(counting).toBe(true);
  expect(points.map(({ takenAt, btc, eth: ether }) => [takenAt, btc, ether])).toEqual([
    [NOW - 100 * DAY, "0", "0"],
    [NOW - 10 * DAY, "0.1", "0"],
    [NOW - DAY, "0.25", "0"],
  ]);
  // Within the 90 days it is by the day.
  expect((await performance("1M")).points).toHaveLength(4);

  expect((await api("GET", "portfolio/performance?period=2W")).status).toBe(400);
});

const last = async () => {
  const all = await db().select().from(snapshots).orderBy(snapshots.takenAt);
  const { status, btcUsd, ethUsd } = all.at(-1) ?? {};
  return [status, btcUsd?.toFixed(), ethUsd?.toFixed()];
};
const tickers = {
  retCode: 0,
  result: {
    list: [
      { symbol: "BTCUSDT", lastPrice: "95000.5" },
      { symbol: "ETHUSDT", lastPrice: "3100" },
    ],
  },
};
const holding = (...coins: [coin: string, equity: string, usdValue: string][]) => ({
  retCode: 0,
  result: {
    list: [{ coin: coins.map(([coin, equity, usdValue]) => ({ coin, equity, usdValue })) }],
  },
});

it("a snapshot takes the prices of BTC and ETH as Bybit values them there, or of the market", async () => {
  await loaded({ trades: NOW - HOUR });
  // The list of coins is of today: nothing else asks for the market.
  await db().insert(listed).values({ symbol: "ETH", listedAt: NOW });
  const held = holding(["BTC", "0.5", "47450"], ["ETH", "2", "6190"]);
  bybitAnswers({ tickers, unified: held });
  await sync();
  expect(await last()).toEqual(["ok", "94900", "3095"]);
  expect(askedFor("tickers")).toHaveLength(0);

  // Only ETH there, and a dust of BTC: its value has too few digits to tell a price.
  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ tickers, unified: holding(["ETH", "2", "6190"], ["BTC", "0.0000001", "0.005"]) });
  await sync();
  expect(await last()).toEqual(["ok", "95000.5", "3095"]);
  expect(askedFor("tickers")).toHaveLength(1);

  // The account did not answer: ETH is carried over, its price is not.
  vi.setSystemTime(NOW + 2 * HOUR);
  bybitAnswers({ tickers, unified: { retCode: 10016, result: {} } });
  await sync();
  expect(await last()).toEqual(["partial", "95000.5", "3100"]);
});

it("a snapshot is whole without the prices of BTC and ETH, and keeps none of an hour ago", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await loaded({ trades: NOW - HOUR });
  bybitAnswers({ tickers });
  await sync();
  expect(await last()).toEqual(["ok", "95000.5", "3100"]);

  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ tickers: { retCode: 10016, result: {} } });
  await sync();
  expect(await last()).toEqual(["ok", undefined, undefined]);
});

it("a coin written off while it still lies there is a loss, as in what was earned", async () => {
  await loaded({ trades: NOW });
  await traded(NOW - 20 * DAY, "buy", "1", "500", "GIFT");
  await taken(NOW - 3 * DAY, [["bybit", "GIFT", "1", "500"], usdt("500")]);
  await taken(NOW - 2 * DAY, [["bybit", "GIFT", "1", null], usdt("500")]);
  await traded(NOW - 1.5 * DAY, "sell", "1", "0", "GIFT");
  await taken(NOW, [["bybit", "GIFT", "1", null], usdt("500")]);
  await count();
  const { points } = await performance();
  // −500 of 1000.
  expect(points.map(({ portfolio, breaks }) => [percent(portfolio), breaks])).toEqual([
    ["0.0000", []],
    [null, []],
    ["-50.0000", []],
  ]);
});

it("a coin written off two days after its price went is a loss too, as in “Earned”", async () => {
  await loaded({ trades: NOW });
  await traded(NOW - 20 * DAY, "buy", "1", "500", "GIFT");
  // Another coin, or no PnL would be known while GIFT has no price.
  await traded(NOW - 20 * DAY, "buy", "1", "500");
  await taken(NOW - 7 * DAY, [["bybit", "GIFT", "1", "500"], eth("1", "500")]);
  for (const days of [5, 4, 3])
    await taken(NOW - days * DAY, [["bybit", "GIFT", "1", null], eth("1", "500")]);
  await traded(NOW - 2.5 * DAY, "sell", "1", "0", "GIFT");
  await taken(NOW - 2 * DAY, [["bybit", "GIFT", "1", null], eth("1", "500")]);
  await taken(NOW, [["bybit", "GIFT", "1", null], eth("1", "500")]);
  await count();
  const { points } = await performance();
  expect(points.map(({ portfolio, breaks }) => [percent(portfolio), breaks])).toEqual([
    ["0.0000", []],
    [null, []],
    [null, []],
    [null, []],
    ["-50.0000", []],
    ["-50.0000", []],
  ]);
  const { portfolio } = Portfolio.parse(await (await api("GET", "portfolio")).json());
  expect(percent(portfolio?.earned["7d"]?.ratio)).toBe("-50.0000");
});
