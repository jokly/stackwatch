import { env } from "cloudflare:workers";
import { Assets } from "@stackwatch/contract/assets";
import { Capital } from "@stackwatch/contract/capital";
import { Portfolio } from "@stackwatch/contract/portfolio";
import { decimal } from "@stackwatch/core/common/decimal";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../../test/api.ts";
import { loaded, paid, type Row, taken, traded } from "../../test/rows.ts";
import { accounts, coins, payouts, transfers } from "../db/schema.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2027, 4, 31, 15);
const ago = (days: number) => NOW - days * DAY;

const db = () => drizzle(env.DB);
const synced = (syncedTo: number) => loaded({ trades: syncedTo });
const interestTo = (syncedTo: number) => loaded({ byusdt: syncedTo });
const into = (protocol: string, at: number, qty: string) =>
  db()
    .insert(transfers)
    .values({
      accountId: "evm:0x1",
      protocol,
      asset: "USDC",
      direction: "in",
      qty: decimal(qty),
      at,
    });

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  await db()
    .insert(accounts)
    .values({ id: "evm:0x1", type: "evm_wallet", name: "Main", createdAt: 1 });
});
afterEach(() => {
  vi.useRealTimers();
});

const eth = (qty: string, usd: string | null): Row => ["bybit", "ETH", qty, usd];
const usdt = (qty: string): Row => ["bybit", "USDT", qty, qty];
const byusdt = (qty: string): Row => ["bybit", "BYUSDT", qty, qty];
const deposit = (protocol: string, qty: string): Row => ["evm:0x1", "USDC", qty, qty, protocol];

async function earned() {
  const { portfolio } = Portfolio.parse(await (await api("GET", "portfolio")).json());
  if (!portfolio) throw new Error("There is no snapshot");
  return portfolio.earned;
}
const usd = async () => {
  const over = await earned();
  return [over["24h"], over["7d"], over["30d"]].map((one) => one && one.usd);
};
/** Of 24 hours and of 7 days, with whether it waits for the interest. */
const late = async () => {
  const over = await earned();
  return [over["24h"], over["7d"]].map((one) => [one?.usd, one?.doubts.interestLate]);
};
/** The coins and the stables of the newest record of the capital, together. */
async function onCapital() {
  const { records } = Capital.parse(await (await api("GET", "capital")).json());
  const change = records[0]?.change;
  return decimal(change?.coinsUsd ?? "")
    .plus(change?.stablesUsd ?? "")
    .toFixed();
}
const record = async (at: number) => {
  const from = at - (at % DAY);
  const day = new Date(at).toISOString().slice(0, 10);
  const entry = { day, from, to: from + DAY, amounts: [] };
  expect((await api("POST", "capital/records", entry)).status).toBe(204);
};
const NO_DOUBTS = {
  startPartial: false,
  tradesLoading: false,
  interestLate: false,
  unpriced: [],
  differing: [],
  untold: [],
};

it("tells what the money brought, not what came or went, the same as the capital", async () => {
  await traded(ago(90), "buy", "2", "3000");
  await taken(ago(30), [eth("2", "6400"), usdt("5000"), byusdt("500"), deposit("Aave", "1000")]);
  // A salary of 2000 came.
  await taken(ago(7), [eth("2", "6000"), usdt("7000"), byusdt("500"), deposit("Aave", "1002")]);
  // 10 SOL bought and sold in between, 1000 moved from Bybit to Morpho, 300 withdrawn to live on.
  await traded(ago(6), "buy", "10", "140", "SOL");
  await taken(ago(3), [
    eth("2", "5900"),
    ["bybit", "SOL", "10", "1500"],
    deposit("Morpho", "1000"),
  ]);
  await traded(ago(2), "sell", "10", "150", "SOL");
  await taken(ago(1), [
    eth("2", "5600"),
    usdt("5800"),
    byusdt("500"),
    deposit("Aave", "1002.5"),
    deposit("Morpho", "1000.2"),
  ]);
  // 600 more into Aave, written down; the market fell.
  await into("Aave", NOW - 12 * HOUR, "600");
  await taken(NOW, [
    eth("2", "5000"),
    usdt("5200"),
    byusdt("500"),
    deposit("Aave", "1602.6"),
    deposit("Morpho", "1000.3"),
  ]);
  await db()
    .insert(payouts)
    .values([
      paid("2027-05-01", "9"),
      paid("2027-05-10", "0.3"),
      paid("2027-05-26", "0.4"),
      paid("2027-05-31", "0.5"),
    ]);
  await interestTo(NOW);
  await synced(NOW);

  const over = await earned();
  // ETH −600; Aave 0.1, Morpho 0.1 and interest 0.5. Of 13902.7.
  expect(over["24h"]).toEqual({
    usd: "-599.3",
    ratio: "-0.043106734663051062",
    doubts: NO_DOUBTS,
  });
  const { portfolio } = Portfolio.parse(await (await api("GET", "portfolio")).json());
  expect(portfolio?.earned24hParts).toEqual([
    { asset: "ETH", protocol: null, usd: "-600" },
    { asset: "BYUSDT", protocol: "Easy Earn", usd: "0.5" },
    { asset: "USDC", protocol: "Aave", usd: "0.1" },
    { asset: "USDC", protocol: "Morpho", usd: "0.1" },
  ]);
  // ETH −1000, SOL 100; Aave 0.6, Morpho 0.3 and interest 0.9. Of 14502.
  expect(over["7d"]).toMatchObject({ usd: "-898.2", doubts: NO_DOUBTS });
  // ETH −1400, SOL 100; Aave 2.6, Morpho 0.3 and interest 1.2. Of 12900.
  expect(over["30d"]).toMatchObject({ usd: "-1295.9", doubts: NO_DOUBTS });

  // The newest record is counted from the one before it: of a month, then of less and less.
  await record(NOW);
  for (const [days, expected] of [
    [30, "-1295.9"],
    [7, "-898.2"],
    [1, "-599.3"],
  ] as const) {
    await record(ago(days));
    expect(await onCapital()).toBe(expected);
  }
});

it("what was moved into a protocol and not written down looks earned until it is", async () => {
  await synced(NOW);
  await taken(ago(1), [usdt("3000"), deposit("Morpho", "1000")]);
  await taken(NOW, [usdt("2000"), deposit("Morpho", "2000.1")]);
  expect(await usd()).toEqual(["1000.1", null, null]);
  await into("Morpho", NOW - HOUR, "1000");
  expect(await usd()).toEqual(["0.1", null, null]);
});

it("says that the interest of the day is not loaded yet, only where there is none of it", async () => {
  // At two in the morning: the last sync of the interest was before it was paid.
  const night = Date.UTC(2027, 4, 31, 2);
  vi.setSystemTime(night);
  await synced(night);
  for (const days of [7, 1, 0]) await taken(night - days * DAY, [byusdt("500")]);
  await db()
    .insert(payouts)
    .values([paid("2027-05-29", "0.3"), paid("2027-05-30", "0.4")]);
  await interestTo(night - 6 * HOUR);
  expect(await late()).toEqual([
    ["0", true],
    ["0.7", false],
  ]);

  await db().insert(payouts).values(paid("2027-05-31", "0.5"));
  await interestTo(night);
  expect(await late()).toEqual([
    ["0.5", false],
    ["1.2", false],
  ]);
});

it("24 hours between two payments say that they are without one", async () => {
  // Asked for at 00:50, before the payment; the closest snapshot a day ago is of after it.
  const night = Date.UTC(2027, 4, 31, 0, 50);
  await taken(Date.UTC(2027, 4, 30, 1, 5), [byusdt("500")]);
  await taken(night, [byusdt("500")]);
  await db().insert(payouts).values(paid("2027-05-30", "0.4"));
  await interestTo(night);
  expect((await earned())["24h"]).toMatchObject({ usd: "0", doubts: { interestLate: true } });
});

it("a deposit that was closed before waits for no interest", async () => {
  const night = Date.UTC(2027, 4, 31, 2);
  await taken(night - DAY, [usdt("500")]);
  await taken(night, [usdt("500")]);
  await db().insert(payouts).values(paid("2027-05-29", "0.4"));
  await interestTo(night - 6 * HOUR);
  expect((await earned())["24h"]?.doubts.interestLate).toBe(false);
});

it("a number that is not known is null, one that may be wrong says why", async () => {
  await traded(ago(90), "buy", "2", "3000");
  // Nobody told the price a month ago; a week ago a source did not answer.
  await taken(ago(30), [eth("2", null)]);
  await taken(ago(7), [eth("2", "6000")], "partial");
  // Half is withdrawn, and no interest is loaded.
  await taken(NOW, [eth("1", "3100"), byusdt("500")]);
  await synced(NOW);

  const over = await earned();
  expect(over["24h"]).toBeNull();
  const doubts = { ...NO_DOUBTS, differing: ["ETH"], untold: ["BYUSDT in Easy Earn"] };
  expect(over["7d"]).toEqual({
    usd: null,
    ratio: null,
    doubts: { ...doubts, startPartial: true },
  });
  expect(over["30d"]).toEqual({
    usd: null,
    ratio: null,
    doubts: { ...doubts, unpriced: ["ETH"] },
  });
});

it("says that the trades up to the snapshot are not loaded", async () => {
  await synced(NOW - HOUR);
  await taken(ago(1), [usdt("10")]);
  await taken(NOW, [usdt("10")]);
  expect((await earned())["24h"]?.doubts.tradesLoading).toBe(true);
});

it("a trade after the snapshot is in the total PnL and not in what was earned", async () => {
  await traded(ago(90), "buy", "2", "3000");
  await taken(ago(1), [eth("2", "6000")]);
  await taken(NOW, [eth("2", "6200")]);
  await traded(NOW + HOUR / 2, "sell", "1", "3500");
  await synced(NOW + HOUR / 2);
  const { portfolio } = Portfolio.parse(await (await api("GET", "portfolio")).json());
  expect(portfolio?.pnl?.realizedUsd).toBe("500");
  expect(portfolio?.earned["24h"]?.usd).toBe("200");
});

const old = (valueUsd: string | null): Row => ["bybit", "OLD", "10", valueUsd];
/** Coins and Saved of each record of the capital, newest first, and of all of them together. */
async function capital() {
  const { records, total } = Capital.parse(await (await api("GET", "capital")).json());
  return [...records.map(({ change }) => change), total].map(
    (one) => one && [one.coinsUsd, one.savedUsd],
  );
}

it("a coin that lost its price is unknown on both screens until it is written off", async () => {
  await db().insert(coins).values({ symbol: "ETH", listedAt: 1 });
  await synced(NOW);
  await traded(ago(90), "buy", "2", "3000");
  await traded(ago(90), "buy", "10", "50", "OLD");
  await taken(ago(30), [eth("2", "6000"), old("900")]);
  // Bybit took it off five days ago; it lies there still.
  await taken(ago(7), [eth("2", "6050"), old("700")]);
  await taken(ago(1), [eth("2", "6080"), old(null)]);
  await taken(NOW, [eth("2", "6100"), old(null)]);
  for (const days of [30, 7, 1, 0]) await record(ago(days));

  // Over 24 hours it has no price at both ends: 20 of ETH.
  expect(await usd()).toEqual(["20", null, null]);
  expect((await earned())["7d"]?.doubts.unpriced).toEqual(["OLD"]);
  // 50 of ETH less 200 of OLD while it had a price.
  expect(await capital()).toEqual([["20", "0"], [null, null], ["-150", "0"], null, [null, null]]);

  const sale = { asset: "OLD", qty: "10", priceUsd: "0.000000001", fee: "0", feeIn: "usd" };
  const sold = await api("POST", "trades", { ...sale, side: "sell", at: ago(5) });
  expect(sold.status).toBe(204);
  // It cost 500: 200 of gain a week ago and 400 a month ago are gone, and the 500 with them.
  expect(await usd()).toEqual(["20", "-649.99999999", "-799.99999999"]);
  expect((await earned())["7d"]?.doubts).toMatchObject({ unpriced: [], differing: [] });
  expect(await capital()).toEqual([
    ["20", "0"],
    ["-669.99999999", "-0.00000001"],
    ["-150", "0"],
    null,
    ["-799.99999999", "-0.00000001"],
  ]);
  const { assets } = Assets.parse(await (await api("GET", "assets")).json());
  expect(assets.find(({ asset }) => asset === "OLD")).toMatchObject({ qty: "10", valueUsd: null });
});

it("the capital since the first record depends on its ends, not on a coin without a price between", async () => {
  await synced(NOW);
  await traded(ago(90), "buy", "2", "3000");
  await taken(ago(30), [eth("2", "6000")]);
  await taken(ago(7), [eth("2", null)]);
  await taken(NOW, [eth("2", "6100")]);
  for (const days of [30, 7, 0]) await record(ago(days));
  expect(await capital()).toEqual([[null, null], [null, null], null, ["100", "0"]]);
});
