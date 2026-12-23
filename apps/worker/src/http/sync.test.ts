import { createScheduledController } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { PortfolioSums } from "@stackwatch/contract/portfolio";
import { Status } from "@stackwatch/contract/status";
import { Costs, Trades } from "@stackwatch/contract/trades";
import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sync } from "../../test/api.ts";
import { loaded } from "../../test/rows.ts";
import executions from "../../test/bybit/executions.json";
import { askedFor, bybitAnswers, bybitAnswersAll, COUNTRY_BLOCK } from "../../test/bybit/fake.ts";
import wallets from "../../test/bybit/wallets.json";
import { snapshotPositions, snapshots } from "../db/schema.ts";
import worker from "../index.ts";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 16, 12);
const EMPTY = { retCode: 0, result: { list: [] } };

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
});

const call = (path: string, method = "GET") =>
  exports.default.fetch(`https://stackwatch.test/api/${path}`, {
    method,
    headers: { Origin: "https://stackwatch.test" },
  });
const trades = async () => Trades.parse(await (await call("trades")).json()).trades;
const costs = async () => Costs.parse(await (await call("costs")).json());
const bybitStatus = async () =>
  Status.parse(await (await call("status")).json()).sources.find((s) => s.source === "bybit");
const startOf = (request?: Request) =>
  Number(new URL(request?.url ?? "").searchParams.get("startTime"));
const db = () => drizzle(env.DB);
const taken = async () =>
  (await db().select().from(snapshots).orderBy(snapshots.id)).map((snapshot) => ({
    takenAt: snapshot.takenAt,
    status: snapshot.status,
    totalUsd: snapshot.totalUsd.toFixed(),
  }));
/** The latest snapshot's: asset, type, quantity, price, value. */
const positions = async () => {
  const [latest] = await db().select().from(snapshots).orderBy(desc(snapshots.id)).limit(1);
  const rows = await db()
    .select()
    .from(snapshotPositions)
    .where(eq(snapshotPositions.snapshotId, latest?.id ?? 0))
    .orderBy(snapshotPositions.asset);
  return rows.map(({ asset, type, qty, priceUsd, valueUsd, stale }) =>
    [asset, type, qty.toFixed(), priceUsd?.toFixed() ?? "none", valueUsd?.toFixed() ?? "none"]
      .join(" ")
      .concat(stale ? " stale" : ""),
  );
};
/** The cron, as Cloudflare calls it. */
const hourly = () => worker.scheduled(createScheduledController(), env);
/** As if the history was checked up to an hour ago: one window is left to ask for. */
const syncedAnHourAgo = () => loaded({ trades: NOW - HOUR });

it("takes coin trades from every page once and counts what the coin cost", async () => {
  await syncedAnHourAgo();
  bybitAnswers({
    trades: [executions.firstPage, executions.lastPage],
    tickers: wallets.tickers,
  });
  expect(await sync()).toBe(200);
  expect(await sync()).toBe(200);

  // Not ETHBTC and USDCUSDT. The second sync brought the same trades.
  const all = await trades();
  expect(all).toHaveLength(3);
  expect(all[0]).toEqual({
    id: 3,
    source: "bybit",
    at: 1_797_332_404_000,
    asset: "ETH",
    side: "sell",
    qty: "0.5",
    priceUsd: "200",
    quoteAsset: "USDC",
    valueUsd: "100",
    feeQty: "0.02",
    feeAsset: "MNT",
    feeUsd: "1",
    executions: 1,
  });
  // (1.25 × 80 + 196 + 4) / (1 + 1) = 150; 0.5 × (200 − 150) − 0.02 × 50 = 24.
  expect(await costs()).toEqual({
    historyComplete: true,
    assets: [{ asset: "ETH", qty: "1.5", averagePriceUsd: "150", realizedPnlUsd: "24" }],
  });
});

it("signs the request the way Bybit checks it", async () => {
  await syncedAnHourAgo();
  bybitAnswers({ trades: [executions.firstPage, EMPTY] });
  await sync();

  const [first, next] = askedFor("trades");
  expect(first?.url).toBe(
    `https://bybit.test/v5/execution/list?category=spot&startTime=${NOW - 2 * HOUR}&endTime=${NOW}&limit=100`,
  );
  expect(first?.headers.get("X-BAPI-API-KEY")).toBe("test-key");
  expect(first?.headers.get("X-BAPI-TIMESTAMP")).toBe("1797422400000");
  // By openssl: timestamp + key + 10000 + query, HMAC-SHA256 with the secret.
  expect(first?.headers.get("X-BAPI-SIGN")).toBe(
    "2088880570c8f08ef8627c6ba421bc6f34e9d7405589a4922bfb8bda91b6e589",
  );
  // The cursor comes encoded and goes back as it came.
  expect(next?.url).toMatch(/&cursor=4%3A1%2C4%3A1$/);
});

it("the first load takes ten weeks a run and keeps the ones done before a failure", async () => {
  bybitAnswers({ trades: [EMPTY, EMPTY, EMPTY, { status: 502, text: "<html>" }] });
  await sync();
  expect(await bybitStatus()).toMatchObject({
    source: "bybit",
    // Of the snapshot, which is there without the trades.
    lastOkAt: NOW,
    error: { message: "Bybit answered HTTP 502", at: NOW },
  });
  vi.setSystemTime(NOW + 1);

  const failedAt = startOf(askedFor("trades")[3]);
  bybitAnswers({});
  await sync();
  expect(askedFor("trades")).toHaveLength(10);
  expect(startOf(askedFor("trades")[0])).toBe(failedAt);
  expect((await bybitStatus())?.error).toBeNull();
  expect((await costs()).historyComplete).toBe(false);
});

it("a window of many trades leaves the next ones to the next sync", async () => {
  const [, buy] = executions.lastPage.result.list;
  const list = Array.from({ length: 50 }, (_, i) => ({ ...buy, execId: `t${i}` }));
  // 50 trades in each of the first two weeks.
  bybitAnswers({ trades: { retCode: 0, result: { list } } });
  await sync();
  expect(askedFor("trades")).toHaveLength(2);
  expect((await bybitStatus())?.error).toBeNull();
});

it("the executions of one order are one trade", async () => {
  await syncedAnHourAgo();
  const [, buy] = executions.lastPage.result.list;
  const list = ["last", "first"].map((execId) => ({ ...buy, execId, orderId: "one" }));
  bybitAnswers({ trades: { retCode: 0, result: { list } } });
  await sync();
  expect(await trades()).toMatchObject([{ qty: "2", valueUsd: "392", executions: 2 }]);
});

it("without a fee currency a fee is in what the trade brought, a rebate in what it took", async () => {
  await syncedAnHourAgo();
  const [, buy] = executions.lastPage.result.list;
  const list = [
    { ...buy, execId: "rebate", orderId: "1", execFee: "-0.01", feeCurrency: "" },
    { ...buy, execId: "fee", orderId: "2", execFee: "0.01", feeCurrency: "" },
  ];
  bybitAnswers({ trades: { retCode: 0, result: { list } } });
  await sync();
  expect((await trades()).map((trade) => [trade.feeAsset, trade.feeUsd])).toEqual([
    ["USDT", "-0.01"],
    ["ETH", "1.96"],
  ]);
});

it.each([
  [
    "a wrong secret, without the key Bybit quotes",
    { retCode: 10004, retMsg: "error sign! origin_string[1797422400000test-key10000]", result: {} },
    "Bybit: the signature is wrong: check BYBIT_API_SECRET (10004)",
  ],
  [
    "an amount that is not a number, without the amount",
    { retCode: 0, result: { list: [{ ...executions.lastPage.result.list[1], execQty: "1,5" }] } },
    "Bybit's answer to /v5/execution/list has another shape: list.0.execQty",
  ],
  [
    "a tax it does not count yet, rather than lose it",
    {
      retCode: 0,
      result: {
        list: [{ ...executions.lastPage.result.list[1], extraFees: '[{"feeType":"TAX"}]' }],
      },
    },
    "Bybit's trades have extra fees (a tax), which are not counted yet",
  ],
  ["a page instead of JSON", { status: 502, text: "<html>" }, "Bybit answered HTTP 502"],
])("the status tells of %s", async (_, answer, message) => {
  await syncedAnHourAgo();
  bybitAnswers({ trades: answer });
  await sync();
  expect((await bybitStatus())?.error?.message).toBe(message);
  expect(await trades()).toEqual([]);
});

it("the cron calls again when Bybit refuses the country, and once when it answers", async () => {
  await syncedAnHourAgo();
  bybitAnswers({ trades: [COUNTRY_BLOCK, COUNTRY_BLOCK, EMPTY] });
  await hourly();
  expect(askedFor("trades")).toHaveLength(3);
  expect((await bybitStatus())?.error).toBeNull();
  expect(await taken()).toEqual([{ takenAt: NOW, status: "ok", totalUsd: "0" }]);

  bybitAnswersAll({ retCode: 10003, result: {} });
  await hourly();
  expect(askedFor("trades")).toHaveLength(1);
});

it("the cron loads the histories also when the snapshot broke, and says that it did", async () => {
  await syncedAnHourAgo();
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  bybitAnswers({ trades: [executions.lastPage], tickers: wallets.tickers });
  await env.DB.prepare("DROP TABLE manual_balances").run();
  await expect(hourly()).rejects.toThrow("The sync broke: sync, HTTP 500");
  expect(await trades()).not.toEqual([]);
});

it("the cron counts the charts of the snapshot it took", async () => {
  await syncedAnHourAgo();
  bybitAnswers({ ...wallets, trades: EMPTY });
  await hourly();
  const answer = await (await call("portfolio/sums?period=1W")).json();
  // ETH and SOL, 8000 + 2100 of 10,000: what is owed is a part of its own.
  expect(PortfolioSums.parse(answer).points.map(({ kinds }) => kinds?.coins)).toEqual(["1.01"]);
});

it.each([
  ["the trades", "trades", "yields", "ok"],
  ["the balances", "unified", "earn", "partial"],
] as const)(
  "refused %s all four times, the cron takes one snapshot",
  async (_, blocked, next, status) => {
    await syncedAnHourAgo();
    bybitAnswers({ ...wallets, trades: EMPTY });
    await hourly();

    vi.setSystemTime(NOW + HOUR);
    bybitAnswers({ ...wallets, [blocked]: COUNTRY_BLOCK });
    await hourly();
    // A call that was refused asks for nothing more.
    expect([askedFor(blocked).length, askedFor(next).length]).toEqual([4, 0]);
    expect((await bybitStatus())?.error?.message).toBe(
      "Bybit refused the country the request came from",
    );
    expect(await taken()).toEqual([
      { takenAt: NOW, status: "ok", totalUsd: "10000" },
      { takenAt: NOW + HOUR, status, totalUsd: "10000" },
    ]);
  },
);

it("balances refused by country are worth a new call, whatever is wrong with the trades", async () => {
  await syncedAnHourAgo();
  bybitAnswers({ trades: { status: 502, text: "<html>" }, unified: COUNTRY_BLOCK });
  expect(await sync()).toBe(503);
  expect(await taken()).toEqual([]);
  expect((await bybitStatus())?.error?.message).toBe(
    "Bybit refused the country the request came from",
  );
});

it("takes a snapshot of both wallets, each coin at one price", async () => {
  await syncedAnHourAgo();
  bybitAnswers(wallets);
  await sync();
  expect(await positions()).toEqual([
    // 2 at 6000 / 1.5 = 4000: the wallet's price, not the ticker's.
    "ETH wallet 2 4000 8000",
    "GIFT wallet 7 none none",
    // 20 × 105.
    "SOL wallet 20 105 2100",
    "USDC loan -400 1 -400",
    "USDT wallet 300 1 300",
  ]);
  // 8000 + 2100 − 400 + 300, without the coin nobody has a price for.
  expect(await taken()).toEqual([{ takenAt: NOW, status: "ok", totalUsd: "10000" }]);
});

it("a debt is a debt, whether or not Bybit puts a minus before its value", async () => {
  await syncedAnHourAgo();
  const coin = [{ coin: "USDC", equity: "-400", usdValue: "400" }];
  bybitAnswers({ unified: { retCode: 0, result: { list: [{ coin }] } } });
  await sync();
  expect(await positions()).toEqual(["USDC loan -400 1 -400"]);
});

it("balances that did not come are carried over, again and again, and then are new", async () => {
  await syncedAnHourAgo();
  bybitAnswers(wallets);
  await sync();
  const before = await positions();

  vi.setSystemTime(NOW + HOUR);
  // One wallet of the two is not enough: half a portfolio would look like a loss.
  bybitAnswers({ ...wallets, funding: { retCode: 10005, result: {} } });
  await sync();
  await sync();
  expect(await positions()).toEqual(before.map((position) => `${position} stale`));
  expect((await bybitStatus())?.error?.message).toBe(
    "Bybit: the API key has no permission for this (10005)",
  );

  bybitAnswers(wallets);
  await sync();
  expect(await positions()).toEqual(before);
  expect((await taken()).map(({ status }) => status)).toEqual(["ok", "partial", "partial", "ok"]);
});

it("trades that did not come do not make the balances old", async () => {
  await syncedAnHourAgo();
  bybitAnswers({ ...wallets, trades: { status: 502, text: "<html>" } });
  await sync();
  expect((await bybitStatus())?.error?.message).toBe("Bybit answered HTTP 502");
  expect(await taken()).toEqual([{ takenAt: NOW, status: "ok", totalUsd: "10000" }]);
});

it("there is no snapshot of zero when the first sync fails", async () => {
  bybitAnswersAll({ retCode: 10003, result: {} });
  expect(await sync()).toBe(200);
  expect(await taken()).toEqual([]);
});
