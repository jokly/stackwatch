import { env } from "cloudflare:workers";
import { AssetPrices } from "@stackwatch/contract/assets";
import { decimal } from "@stackwatch/core/common/decimal";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../../test/api.ts";
import { loaded, taken, traded } from "../../test/rows.ts";
import { priceLinks, snapshotPositions, trades } from "../db/schema.ts";

const DAY = 24 * 3_600_000;
const NOW = Date.UTC(2026, 11, 18, 12);
const TODAY = Date.UTC(2026, 11, 18);
const UNKNOWN = { retCode: 10001, retMsg: "Not supported symbols", result: {} };
const candle = (at: number, close = "11") => [String(at), "10", "12", "9", close, "5", "50"];
const candles = (...list: string[][]) => ({ retCode: 0, result: { list } });
const TOKEN = `0x${"ab".repeat(20)}`;

let asked: URL[] = [];
/** The sources: Bybit's candles by the address, and DefiLlama's prices of any token. */
function answer(kline: (url: URL) => object | Response, line: [at: number, price: number][] = []) {
  asked = [];
  vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
    const url = new URL(new Request(input, init).url);
    asked.push(url);
    const key = decodeURIComponent(url.pathname).replace("/chart/", "");
    const points = line.map(([at, price]) => ({ timestamp: at / 1000, price }));
    const body =
      url.pathname === "/v5/market/kline"
        ? kline(url)
        : { coins: line.length > 0 ? { [key]: { symbol: "X", prices: points } } : {} };
    return Promise.resolve(body instanceof Response ? body : Response.json(body));
  });
}
async function told(asset: string, period = "3M") {
  const response = await api("GET", `assets/${encodeURIComponent(asset)}/prices?period=${period}`);
  expect(response.status).toBe(200);
  return AssetPrices.parse(await response.json());
}
const prices = async (asset: string, period?: string) => (await told(asset, period)).points;
const paths = () => asked.map(({ host, pathname }) => `${host}${pathname}`);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("gives the candles of Bybit, oldest first, and asks nobody else", async () => {
  answer(() => candles(candle(TODAY, "11.50"), candle(TODAY - DAY)));
  const ohl = { openUsd: "10", highUsd: "12", lowUsd: "9" };
  expect(await prices("SOL")).toEqual([
    { at: TODAY - DAY, priceUsd: "11", candle: ohl, trades: [] },
    { at: TODAY, priceUsd: "11.5", candle: ohl, trades: [] },
  ]);
  expect(asked.map(({ searchParams }) => Object.fromEntries(searchParams))).toEqual([
    {
      category: "spot",
      symbol: "SOLUSDT",
      interval: "D",
      start: String(TODAY - 90 * DAY),
      end: String(NOW),
      limit: "1000",
    },
  ]);
});

it("shows a coin taken off Bybit up to its last candle", async () => {
  const last = TODAY - 200 * DAY;
  const days = Array.from({ length: 120 }, (_, i) => candle(last - i * DAY));
  answer(({ searchParams }) => {
    if (searchParams.get("interval") === "W") return candles(candle(last - 3 * DAY));
    const [from, to] = ["start", "end"].map((name) => Number(searchParams.get(name)));
    return candles(...days.filter(([at]) => Number(at) >= (from ?? 0) && Number(at) <= (to ?? 0)));
  });
  await traded(last - 10 * DAY, "buy", "2", "10", "GONE");
  const points = await prices("GONE");
  expect([points.length, points[0]?.at, points.at(-1)?.at]).toEqual([90, last - 89 * DAY, last]);
  expect(points.filter(({ trades: made }) => made.length > 0).map(({ at }) => at)).toEqual([
    last - 10 * DAY,
  ]);
  expect(new Set(paths())).toEqual(new Set(["bybit.test/v5/market/kline"]));
});

it("tells the last day of a coin taken off Bybit, the same in every period, and of no other", async () => {
  // A Friday; its week began in the month before.
  const last = Date.UTC(2026, 4, 1);
  answer(({ searchParams }) => {
    const step = searchParams.get("interval");
    const at = step === "W" ? Date.UTC(2026, 3, 27) : step === "60" ? last + DAY / 2 : last;
    const isAsked =
      Number(searchParams.get("start")) <= at && at <= Number(searchParams.get("end"));
    return isAsked ? candles(candle(at)) : candles();
  });
  for (const period of ["1W", "3M", "1Y", "All"])
    expect(await told("GONE", period)).toMatchObject({ lastDay: "2026-05-01", points: [{}] });

  // The request for the day fails: the week is told, and the candles are there.
  answer(({ searchParams }) =>
    searchParams.get("interval") === "W"
      ? candles(candle(Date.UTC(2026, 3, 27)))
      : new Response("", { status: 502 }),
  );
  expect(await told("GONE", "All")).toMatchObject({ lastDay: "2026-04-27", points: [{}] });

  // Nine days ago: less than two candles of "All", which begin on Mondays.
  const recent = Date.UTC(2026, 11, 9);
  answer(({ searchParams }) =>
    candles(candle(searchParams.get("interval") === "W" ? Date.UTC(2026, 11, 7) : recent)),
  );
  for (const period of ["3M", "All"])
    expect((await told("GONE", period)).lastDay).toBe("2026-12-09");

  // Traded, or silent for some hours only.
  for (const at of [TODAY, NOW - DAY]) {
    answer(() => candles(candle(at)));
    for (const period of ["1W", "3M", "All"])
      expect((await told("SOL", period)).lastDay).toBeNull();
  }
  answer(() => candles(candle(last)), [[NOW, 1]]);
  expect((await told("DAI")).lastDay).toBeNull();
});

it("gives DefiLlama's line of a dollar Bybit has no pair of, by its contract in the code", async () => {
  // The nearest price of a coin priced seldom comes twice.
  const line: [number, number][] = [
    [NOW - DAY, 1.1],
    [NOW - DAY, 1.1],
    [NOW, 1.12],
  ];
  answer(() => UNKNOWN, line);
  expect(await prices("sUSDS")).toEqual([
    { at: NOW - DAY, priceUsd: "1.1", candle: null, trades: [] },
    { at: NOW, priceUsd: "1.12", candle: null, trades: [] },
  ]);
  const contract = "0xa3931d71877c0e7a3148cb7eb4463524fec27fbd";
  expect(paths().at(-1)).toBe(`coins.llama.fi/chart/ethereum:${contract}`);
  expect(asked.at(-1)?.search).toBe(`?end=${NOW / 1000}&span=91&period=1d`);

  await prices("BYUSDT", "All");
  expect(asked[2]?.searchParams.get("symbol")).toBe("USDTUSDT");
  const usdt = "0xdac17f958d2ee523a2206206994597c13d831ec7";
  expect(paths().at(-1)).toBe(`coins.llama.fi/chart/ethereum:${usdt}`);
  expect(asked.at(-1)?.searchParams.get("span")).toBe("500");
});

it("a dollar taken off Bybit goes on with DefiLlama, not up to its last candle", async () => {
  answer(() => candles(candle(TODAY - 200 * DAY)), [[NOW, 1]]);
  expect((await prices("DAI", "All")).map(({ at }) => at)).toEqual([NOW]);
  expect((await prices("DAI")).map(({ at }) => at)).toEqual([NOW]);
});

it("looks a token with a contract in its name up by the contract alone", async () => {
  const name = "UP (0xabab…abab)";
  await taken(NOW - DAY, [["bybit", name, "5", "5"]]);
  await drizzle(env.DB)
    .update(snapshotPositions)
    .set({
      parts: [
        { chain: "base", qty: decimal("5"), contract: TOKEN, receipt: null, receiptName: null },
      ],
    });
  answer(() => candles(candle(TODAY)), [[NOW, 1]]);
  expect(await prices(name)).toHaveLength(1);
  expect(paths()).toEqual([`coins.llama.fi/chart/base:${TOKEN}`]);
});

it("finds a coin off the spot by the contract an exchange told, and has nothing of an unknown one", async () => {
  await drizzle(env.DB)
    .insert(priceLinks)
    .values({ asset: "BOGUS", chain: "ethereum", contract: TOKEN, checkedAt: NOW });
  answer(() => candles(), [[NOW, 1]]);
  expect(await prices("BOGUS")).toHaveLength(1);
  answer(() => candles(), [[NOW, 1]]);
  expect(await prices("NOBODY")).toEqual([]);
  expect(new Set(paths())).toEqual(new Set(["bybit.test/v5/market/kline"]));
});

it("a source that fails is an error that names it, and Bybit's is no reason to ask another", async () => {
  answer(() => new Response("", { status: 502 }), [[NOW, 1]]);
  const response = await api("GET", "assets/USDT/prices?period=3M");
  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({ error: "Bybit answered HTTP 502" });
  expect(asked).toHaveLength(1);
  expect((await api("GET", "assets/USDT/prices?period=2M")).status).toBe(400);

  // The code of an unknown pair, but of another mistake.
  answer(() => ({ retCode: 10001, retMsg: "Invalid period!", result: {} }), [[NOW, 1]]);
  const refused = await api("GET", "assets/USDT/prices?period=3M");
  expect(refused.status).toBe(502);
  expect(await refused.json()).toEqual({ error: "Bybit: the request was refused (10001)" });
  expect(asked).toHaveLength(1);
});

it("gives the prices without the trades when those do not come", async () => {
  const log = vi.spyOn(console, "error").mockReturnValue();
  answer(() => candles(candle(TODAY)));
  await env.DB.exec("ALTER TABLE trades RENAME TO gone");
  try {
    expect(await prices("SOL")).toMatchObject([{ at: TODAY, trades: [] }]);
  } finally {
    await env.DB.exec("ALTER TABLE gone RENAME TO trades");
  }
  expect(log).toHaveBeenCalledOnce();
});

it("marks a trade later than the last price of a line, and one in the first hours of the period", async () => {
  const HOUR = DAY / 24;
  answer(() => UNKNOWN, [[NOW - 5 * HOUR, 1]]);
  await traded(NOW - HOUR, "buy", "2", "1", "USDT");
  expect((await prices("USDT", "1W"))[0]?.trades).toHaveLength(1);

  const first = TODAY - 90 * DAY;
  answer(({ searchParams }) =>
    candles(candle(TODAY), ...(Number(searchParams.get("start")) <= first ? [candle(first)] : [])),
  );
  await traded(first + 17 * HOUR, "buy", "2", "10", "SOL");
  expect((await prices("SOL"))[0]?.trades).toHaveLength(1);
});

it("marks every order of the period, manual ones too, and no reward", async () => {
  await loaded();
  answer(() => candles(candle(TODAY), candle(TODAY - DAY)));
  const row = {
    accountId: "bybit",
    source: "bybit",
    asset: "SOL",
    side: "buy" as const,
    qty: decimal("1"),
    priceUsd: decimal("10"),
    quoteAsset: "USDT" as const,
    feeQty: decimal("0"),
    feeAsset: "USDT",
    feeUsd: decimal("0"),
  };
  const db = drizzle(env.DB);
  for (let i = 0; i < 120; i++)
    await db.insert(trades).values({ ...row, externalId: `${i}`, at: TODAY - DAY + i });
  await db.insert(trades).values([
    // Two executions of one order.
    { ...row, externalId: "a", orderId: "o", side: "sell", at: TODAY + 1 },
    { ...row, externalId: "b", orderId: "o", side: "sell", at: TODAY + 2, priceUsd: decimal("12") },
  ]);
  await db.insert(trades).values([
    { ...row, source: "manual", at: TODAY + 3 },
    { ...row, source: "manual", side: "reward", priceUsd: decimal("0"), at: TODAY + 4 },
    // Before the first candle.
    { ...row, source: "manual", at: TODAY - 2 * DAY },
  ]);
  const [first, second] = await prices("SOL");
  expect(first?.trades).toHaveLength(120);
  expect(second?.trades.map(({ side, qty, priceUsd }) => [side, qty, priceUsd])).toEqual([
    ["sell", "2", "11"],
    ["buy", "1", "10"],
  ]);
});
