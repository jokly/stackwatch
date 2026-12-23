import { env } from "cloudflare:workers";
import { Assets } from "@stackwatch/contract/assets";
import { ManualBalances } from "@stackwatch/contract/balances";
import { Portfolio } from "@stackwatch/contract/portfolio";
import { LatestSnapshot } from "@stackwatch/contract/snapshots";
import { Status } from "@stackwatch/contract/status";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loaded } from "../../test/rows.ts";
import { api, sync } from "../../test/api.ts";
import { askedFor, bybitAnswers, bybitAnswersAll, COUNTRY_BLOCK } from "../../test/bybit/fake.ts";
import wallets from "../../test/bybit/wallets.json";
import { accounts, coins } from "../db/schema.ts";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 16, 12);
const db = () => drizzle(env.DB);

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  // One window of trades is left to ask for.
  await loaded({ trades: NOW - HOUR });
});
afterEach(() => {
  vi.useRealTimers();
});

const add = (place: string, asset: string, qty: string) =>
  api("POST", "balances", { place, asset, qty });
/** `balance`: the ID of the place and the coin. */
const change = (balance: string, to: { place?: string; qty?: string }) =>
  api("PUT", `balances/${balance}`, to);
const list = async () => {
  const { balances } = ManualBalances.parse(await (await api("GET", "balances")).json());
  return balances.map(({ place, asset, qty }) => `${place} ${asset} ${qty}`);
};
/** Asset, quantity, value and whether it is old, by the latest snapshot. */
const assets = async () =>
  Assets.parse(await (await api("GET", "assets")).json()).assets.map(
    ({ asset, qty, valueUsd, stale }) => `${asset} ${qty} ${valueUsd}${stale ? " stale" : ""}`,
  );
const snapshot = async () =>
  LatestSnapshot.parse(await (await api("GET", "snapshots/latest")).json()).snapshot;
const pricesError = async () =>
  Status.parse(await (await api("GET", "status")).json()).sources.find(
    ({ source }) => source === "prices",
  )?.error?.message;
/** When each coin was named last. */
const listed = async () =>
  (await db().select().from(coins).orderBy(coins.symbol)).map((c) => [c.symbol, c.listedAt]);

it("a balance is added, changed and taken away, and each next snapshot has it so", async () => {
  bybitAnswers(wallets);
  await sync();
  const onBybit = ["ETH 2 8000", "GIFT 7 null", "SOL 20 2100", "USDC -400 -400", "USDT 300 300"];
  expect(await assets()).toEqual(onBybit);

  expect((await add("OKX", "sol", "10")).status).toBe(204);
  expect((await add(" okx ", "USDT", "50")).status).toBe(204);
  expect((await add("Cold wallet", "SOL", "1.5")).status).toBe(204);
  expect(await list()).toEqual(["Cold wallet SOL 1.5", "OKX SOL 10", "OKX USDT 50"]);
  await sync();
  // SOL: 20 on Bybit, 10 and 1.5 elsewhere, 31.5 × 105.
  expect(await assets()).toEqual([
    "ETH 2 8000",
    "GIFT 7 null",
    "SOL 31.5 3307.5",
    "USDC -400 -400",
    "USDT 350 350",
  ]);

  expect((await change("manual:okx/SOL", { qty: "4" })).status).toBe(204);
  expect((await api("DELETE", "balances/manual:okx/USDT")).status).toBe(204);
  expect((await api("DELETE", "balances/manual:cold%20wallet/SOL")).status).toBe(204);
  expect(await list()).toEqual(["OKX SOL 4"]);
  await sync();
  expect(await assets()).toEqual(onBybit.with(2, "SOL 24 2520"));
});

it("a balance written down while Bybit answers is in the snapshot of that sync", async () => {
  await db().insert(coins).values({ symbol: "SOL", listedAt: NOW });
  await add("OKX", "SOL", "10");
  bybitAnswers({ tickers: wallets.tickers });
  const bybit = vi.mocked(globalThis.fetch);
  const answer = bybit.getMockImplementation();
  bybit.mockImplementation(async (input, init) => {
    if (new Request(input, init).url.includes("tickers")) await add("OKX", "USDT", "50");
    return answer?.(input, init) ?? Response.error();
  });
  await sync();
  expect(await assets()).toEqual(["SOL 10 1050", "USDT 50 50"]);
});

it("a place is spelled as it was first, until nothing is left in it", async () => {
  await add("okx", "USDT", "50");
  await db().insert(coins).values({ symbol: "SOL", listedAt: NOW });
  await add("OKX", "SOL", "1");
  expect(await list()).toEqual(["okx SOL 1", "okx USDT 50"]);
  await api("DELETE", "balances/manual:okx/SOL");
  await api("DELETE", "balances/manual:okx/USDT");
  await add("OKX", "USDT", "5");
  expect(await list()).toEqual(["OKX USDT 5"]);
});

it("each place is a part of the portfolio, and the parts are all of it", async () => {
  bybitAnswers(wallets);
  await add("OKX", "USDT", "50");
  await db().insert(coins).values({ symbol: "SOL", listedAt: NOW });
  await add("OKX", "SOL", "10");
  await add("Cold wallet", "SOL", "2");
  await sync();
  const { portfolio } = Portfolio.parse(await (await api("GET", "portfolio")).json());
  // Bybit: 8000 + 2100 + 300, and 400 owed. OKX: 10 × 105 + 50. Cold wallet: 2 × 105.
  expect(portfolio?.totalUsd).toBe("11310");
  expect(
    portfolio?.byAccount.map(({ account, valueUsd }) => `${account.name} ${valueUsd}`).toSorted(),
  ).toEqual(["Bybit -400", "Bybit 10400", "Cold wallet 210", "OKX 1100"]);
});

/** The parts of the portfolio, by the latest snapshot. */
const parts = async () =>
  Portfolio.parse(await (await api("GET", "portfolio")).json())
    .portfolio?.byAccount.map(
      ({ account, valueUsd }) => `${account.id} ${account.name} ${valueUsd}`,
    )
    .toSorted();

it("a new name is for the whole place, also in the snapshots there are", async () => {
  bybitAnswers({ tickers: wallets.tickers });
  await db().insert(coins).values({ symbol: "SOL", listedAt: NOW });
  await add("Old phone", "SOL", "2");
  await add("Old phone", "USDT", "50");
  await sync();
  expect(
    (await change("manual:old%20phone/SOL", { place: " Cold  wallet ", qty: "3" })).status,
  ).toBe(204);
  expect(await list()).toEqual(["Cold wallet SOL 3", "Cold wallet USDT 50"]);
  // 2 × 105 + 50: the snapshot is the one from before.
  expect(await parts()).toEqual(["manual:old phone Cold wallet 260"]);

  // The new name finds the place, the old one is another place from now on.
  await db().insert(coins).values({ symbol: "ETH", listedAt: NOW });
  await add("cold wallet", "ETH", "1");
  await add("Old phone", "USDT", "7");
  expect(await list()).toEqual([
    "Cold wallet ETH 1",
    "Cold wallet SOL 3",
    "Cold wallet USDT 50",
    "Old phone USDT 7",
  ]);
  await sync();
  // 3 × 105 + 50 + 4100, the price of ETH.
  expect(await parts()).toEqual([
    "manual:old phone Cold wallet 4465",
    "manual:old phone:2 Old phone 7",
  ]);
});

it("a new name alone leaves the quantity and when it was written down", async () => {
  await add("OKX", "USDT", "50");
  vi.setSystemTime(NOW + HOUR);
  await change("manual:okx/USDT", { place: "Kraken" });
  expect(await (await api("GET", "balances")).json()).toMatchObject({
    balances: [{ place: "Kraken", qty: "50", updatedAt: NOW }],
  });
});

it("a name in use is refused, and the quantity with it", async () => {
  await add("OKX", "USDT", "50");
  await add("Kraken", "USDT", "7");
  const refused = await change("manual:kraken/USDT", { place: " okx ", qty: "8" });
  expect(refused.status).toBe(422);
  expect(await refused.json()).toMatchObject({
    fields: { place: "OKX is another place in the list: use a new name" },
  });
  expect((await change("manual:kraken/USDT", { place: "Bybit Earn" })).status).toBe(422);
  expect(await list()).toEqual(["Kraken USDT 7", "OKX USDT 50"]);
  // Not there, whatever the name.
  expect((await change("manual:kraken/BTC", { place: "OKX" })).status).toBe(404);
  expect((await change("manual:kraken/USDT", { place: "KRAKEN" })).status).toBe(204);
  expect(await list()).toEqual(["KRAKEN USDT 7", "OKX USDT 50"]);
});

it("the name of an empty place is free, and goes to the place that took it", async () => {
  await add("OKX", "USDT", "50");
  await api("DELETE", "balances/manual:okx/USDT");
  await add("Old phone", "USDT", "7");
  expect((await change("manual:old%20phone/USDT", { place: "OKX" })).status).toBe(204);
  expect(await (await add("okx", "USDT", "1")).json()).toMatchObject({
    fields: { asset: "USDT in okx is in the list already: change it there" },
  });
  expect(await list()).toEqual(["OKX USDT 7"]);
});

it("the account of the manual trades is no place: it is neither renamed nor filled", async () => {
  await db()
    .insert(accounts)
    .values({ id: "manual", type: "manual", name: "Manual trades", createdAt: NOW });
  expect((await change("manual/USDT", { place: "Mine" })).status).toBe(404);
  expect((await change("bybit/USDT", { place: "Mine" })).status).toBe(404);
  expect((await add("Manual trades", "USDT", "5")).status).toBe(204);
  const names = await db().select({ id: accounts.id, name: accounts.name }).from(accounts);
  expect(names.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual([
    { id: "bybit", name: "Bybit" },
    { id: "bybit-earn", name: "Bybit Earn" },
    { id: "manual", name: "Manual trades" },
    { id: "manual:manual trades", name: "Manual trades" },
  ]);
});

it("says what is wrong with each value, and what is not there", async () => {
  await db().insert(coins).values({ symbol: "SOL", listedAt: NOW });
  await add("OKX", "SOL", "10");
  const again = await add("okx", "SOL", "3");
  expect(again.status).toBe(422);
  expect(await again.json()).toMatchObject({
    fields: { asset: "SOL in okx is in the list already: change it there" },
  });
  expect(await (await add("Bybit", "NOPE", "0")).json()).toMatchObject({
    fields: {
      place: "Balances on Bybit come by themselves: name another place",
      asset: "Bybit does not trade NOPE for USDT, so it has no price here",
      qty: "Enter a quantity above zero",
    },
  });
  expect((await change("manual:okx/SOL", { qty: "0" })).status).toBe(422);
  expect((await change("manual:okx/BTC", { qty: "1" })).status).toBe(404);
  expect((await api("DELETE", "balances/bybit/SOL")).status).toBe(404);
  expect(await list()).toEqual(["OKX SOL 10"]);
});

it("without Bybit the balances of now are counted by the prices of before", async () => {
  bybitAnswers(wallets);
  await sync();
  await add("OKX", "SOL", "10");
  await add("OKX", "MNT", "3");

  vi.setSystemTime(NOW + HOUR);
  bybitAnswersAll({ status: 502, text: "<html>" });
  expect(await sync()).toBe(200);
  expect(await snapshot()).toMatchObject({ status: "partial" });
  expect(await pricesError()).toBe("Bybit answered HTTP 502");
  expect(await assets()).toEqual([
    "ETH 2 8000 stale",
    "GIFT 7 null stale",
    // It was nowhere before: its price is not known.
    "MNT 3 null stale",
    // 30 × 105.
    "SOL 30 3150 stale",
    "USDC -400 -400 stale",
    "USDT 300 300 stale",
  ]);
});

it("when only the prices did not come, only what needs them is old", async () => {
  await db().insert(coins).values({ symbol: "ETH", listedAt: NOW });
  await add("OKX", "ETH", "1");
  // ETH on Bybit tells its value itself.
  bybitAnswers({ unified: wallets.unified, tickers: wallets.tickers });
  await sync();
  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ unified: wallets.unified, tickers: { status: 502, text: "<html>" } });
  await sync();
  expect(await snapshot()).toMatchObject({ status: "partial" });
  expect(await pricesError()).toBe("Bybit answered HTTP 502");
  // 1.5 × 4000 + 1 × 4000: the larger position's price, not the ticker's 4100.
  expect(await assets()).toEqual(["ETH 2.5 10000 stale", "USDC -400 -400"]);
});

it("prices refused by country are worth a new call, and the last one takes the old ones", async () => {
  await db().insert(coins).values({ symbol: "ETH", listedAt: NOW });
  await add("OKX", "ETH", "1");
  bybitAnswers({ unified: wallets.unified, tickers: COUNTRY_BLOCK });
  expect(await sync()).toBe(503);
  expect(await snapshot()).toBeNull();
  expect((await api("POST", "sync?final=true")).status).toBe(200);
  expect(await snapshot()).toMatchObject({ status: "partial" });
});

it("the list of coins is renewed once a day, by the same answer the prices are from", async () => {
  bybitAnswers(wallets);
  await sync();
  // Not SOLBTC, nor GIFT, which has not traded yet.
  expect(await listed()).toEqual([
    ["ETH", NOW],
    ["MNT", NOW],
    ["SOL", NOW],
  ]);
  expect(askedFor("tickers")).toHaveLength(1);
  // It is open to everyone: no key goes with it.
  expect(askedFor("tickers")[0]?.headers.has("X-BAPI-SIGN")).toBe(false);

  const withoutMnt = wallets.tickers.result.list.filter(({ symbol }) => symbol !== "MNTUSDT");
  // Asked for the prices of BTC and ETH alone, and the list is not old.
  vi.setSystemTime(NOW + 23 * HOUR);
  bybitAnswers({ tickers: { retCode: 0, result: { list: withoutMnt } } });
  await sync();
  expect(await listed()).toHaveLength(3);

  vi.setSystemTime(NOW + 24 * HOUR);
  bybitAnswers({ tickers: { retCode: 0, result: { list: withoutMnt } } });
  await sync();
  expect(await listed()).toEqual([
    ["ETH", NOW + 24 * HOUR],
    ["SOL", NOW + 24 * HOUR],
  ]);
});

it.each([
  ["that broke", { status: 502, text: "<html>" }, "Bybit answered HTTP 502"],
  ["without coins", { retCode: 0, result: { list: [] } }, undefined],
])("a list %s leaves the old one, and the snapshot is whole", async (_, tickers, message) => {
  const day = 24 * HOUR;
  await db()
    .insert(coins)
    .values({ symbol: "ETH", listedAt: NOW - day });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  bybitAnswers({ tickers });
  expect(await sync()).toBe(200);
  expect(askedFor("tickers")).toHaveLength(1);
  expect(await listed()).toEqual([["ETH", NOW - day]]);
  expect(await pricesError()).toBe(message);
  expect(await snapshot()).toMatchObject({ status: "ok" });
});
