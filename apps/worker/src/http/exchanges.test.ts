import { env } from "cloudflare:workers";
import { AssetDetail, Assets } from "@stackwatch/contract/assets";
import { Moves } from "@stackwatch/contract/moves";
import { Portfolio } from "@stackwatch/contract/portfolio";
import { Status } from "@stackwatch/contract/status";
import { Costs, Trades } from "@stackwatch/contract/trades";
import { decimal } from "@stackwatch/core/common/decimal";
import { SourceBusy, SourceError } from "@stackwatch/core/sync/source";
import type { Fill } from "@stackwatch/core/trades/trade";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, sync } from "../../test/api.ts";
import {
  askedFor,
  askedInAll,
  bybitAnswers,
  bybitAnswersAll,
  COUNTRY_BLOCK,
} from "../../test/bybit/fake.ts";
import wallets from "../../test/bybit/wallets.json";
import { apiWith, fakeExchange } from "../../test/exchange/fake.ts";
import { loaded } from "../../test/rows.ts";
import { coins, snapshots } from "../db/schema.ts";
import { bybit } from "../sources/bybit/bybit.ts";
import type { Exchange, Page } from "../use-cases/exchange.ts";

const HOUR = 3_600_000;
const NOW = Date.UTC(2026, 11, 16, 12);
const db = () => drizzle(env.DB);
type Ask = ReturnType<typeof apiWith>;

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  await loaded({ trades: NOW - HOUR, moves: NOW - HOUR, flexible: NOW, onchain: NOW, byusdt: NOW });
});
afterEach(() => {
  vi.useRealTimers();
});

function withBybit(...others: Exchange[]): Ask {
  const own = bybit(env);
  if (!own) throw new Error("The environment of the tests has no key of Bybit");
  return apiWith(own, ...others);
}
const portfolio = async (ask: Ask) =>
  Portfolio.parse(await (await ask("GET", "portfolio")).json()).portfolio;
const assets = async (ask: Ask) =>
  Assets.parse(await (await ask("GET", "assets")).json()).assets.map(
    ({ asset, qty, tradesQty, stale }) =>
      [asset, qty, tradesQty ?? "same", ...(stale ? ["stale"] : [])].join(" "),
  );
const status = async (ask: Ask) => Status.parse(await (await ask("GET", "status")).json()).sources;
const errors = async (ask: Ask) =>
  (await status(ask)).map(({ source, error }) => [source, error?.message ?? null]);
const costs = async (ask: Ask) =>
  Costs.parse(await (await ask("GET", "costs")).json()).assets.map(
    ({ asset, qty, averagePriceUsd }) => `${asset} ${qty} at ${averagePriceUsd}`,
  );
const taken = async () =>
  (await db().select().from(snapshots).orderBy(snapshots.id)).map((one) => one.status);

const fill = (change: Partial<Fill> = {}): Fill => ({
  externalId: "1",
  orderId: "1",
  asset: "ETH",
  side: "buy",
  qty: decimal("1"),
  priceUsd: decimal("2000"),
  quoteAsset: "USDT",
  feeQty: decimal("0"),
  feeAsset: "USDT",
  at: NOW - HOUR,
  ...change,
});
/** A history that has these rows and is whole after them. */
const historyOf =
  <Row>(...rows: Row[]) =>
  (cursor: string | null, now: number): Promise<Page<Row>> =>
    Promise.resolve({
      rows: cursor === null ? rows : [],
      cursor: "all",
      syncedTo: now,
      more: false,
    });

const broken = () => Promise.reject(new TypeError("a bug"));
const failing = () => Promise.reject(new SourceError("Trades did not come"));
const busy = () => Promise.reject(new SourceBusy("Fake: too many requests"));

it("the snapshot has the coins of both, and the status a line for each", async () => {
  bybitAnswers(wallets);
  const ask = withBybit(fakeExchange([["SOL", "10"]]));
  expect(await sync(ask)).toBe(200);
  const whole = await portfolio(ask);
  // 10,000 on Bybit and 10 SOL at 105, the open price.
  expect(whole?.totalUsd).toBe("11050");
  expect(whole?.byAccount.map(({ account, valueUsd }) => [account.name, valueUsd])).toEqual([
    ["Bybit", "10400"],
    ["Bybit", "-400"],
    ["Fake", "1050"],
  ]);
  expect(await status(ask)).toMatchObject([
    { source: "bybit", name: "Bybit", history: { complete: true }, asksKey: true },
    { source: "fake", name: "Fake", lastOkAt: NOW, history: null, asksKey: false, key: null },
    { source: "prices", name: "Prices", lastOkAt: NOW, error: null },
  ]);
  const { positions } = AssetDetail.parse(await (await ask("GET", "assets/SOL")).json());
  expect(positions.map(({ account, qty }) => [account.name, qty])).toEqual([
    ["Bybit", "20"],
    ["Fake", "10"],
  ]);
});

it("one that did not answer keeps its coins, and nothing is compared with the trades", async () => {
  bybitAnswers(wallets);
  await sync(withBybit(fakeExchange([["SOL", "10"]])));
  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ ...wallets, funding: { retCode: 0, result: { balance: [] } } });
  const ask = withBybit(
    fakeExchange(new SourceError("Fake did not answer"), { trades: historyOf(fill()) }),
  );
  await sync(ask);
  expect(await taken()).toEqual(["ok", "partial"]);
  // Bybit is new: without what was in Funding.
  expect(await assets(ask)).toEqual(["ETH 1.5 same", "SOL 10 same stale", "USDC -400 same"]);
  expect(await errors(ask)).toEqual([
    ["bybit", null],
    ["fake", "Fake did not answer"],
    ["prices", null],
  ]);
});

const badNumber = () => Promise.reject(new Error("Not a decimal number: 12,5 of a secret coin"));
it.each<[string, Partial<Exchange>, string[]]>([
  ["the balances", { balances: badNumber }, ["Something broke on the server", "none"]],
  ["Earn", { earn: badNumber }, ["Something broke on the server", "none"]],
  ["the contracts", { contracts: badNumber }, ["none", "Something broke on the server"]],
])("a bug in %s of one exchange leaves the snapshot of the other", async (_, bug, told) => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  bybitAnswers(wallets);
  await sync(withBybit(fakeExchange([["USDT", "50"]])));
  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ ...wallets, funding: { retCode: 0, result: { balance: [] } } });
  const held: [string, string][] = [
    ["USDT", "50"],
    ["FAKECOIN", "1"],
  ];
  const ask = withBybit(fakeExchange(held, bug));
  expect(await sync(ask)).toBe(200);
  expect(await taken()).toHaveLength(2);
  // 5600 on Bybit, new, and 50.
  expect((await portfolio(ask))?.totalUsd).toBe("5650");
  expect((await errors(ask)).map(([, message]) => message ?? "none")).toEqual(["none", ...told]);
  // Where it broke, not what the exchange said.
  const log = logged.mock.calls.flat().join("\n");
  expect(log).toContain("fake broke: Error\n    at ");
  expect(log).not.toContain("secret");
});

it.each<[string, Partial<Exchange>, string | null]>([
  ["the trades", { trades: badNumber }, "Something broke on the server"],
  [
    "the interest",
    { interest: [{ protocol: "Savings", earn: false, daily: true, history: badNumber }] },
    "Something broke on the server",
  ],
  ["the moves", { moves: badNumber }, "Deposits and withdrawals: Something broke on the server"],
  // It goes beside the histories: only the log tells.
  ["the key", { key: badNumber }, null],
])(
  "a bug in %s is told in the status, and the log does not quote the exchange",
  async (_, bug, told) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    bybitAnswers(wallets);
    const ask = withBybit(fakeExchange([["USDT", "50"]], bug));
    expect(await sync(ask)).toBe(200);
    expect(await errors(ask)).toEqual([
      ["bybit", null],
      ["fake", told],
      ["prices", null],
    ]);
    const log = logged.mock.calls.flat().join("\n");
    expect(log).toContain("fake broke: Error\n    at ");
    expect(log).not.toContain("secret");
  },
);

it("an exchange that tells no contracts does not stop another that does, and is asked again", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  bybitAnswers({ defillama: { coins: {} } });
  const first = vi.fn<NonNullable<Exchange["contracts"]>>(badNumber);
  const second = vi.fn<NonNullable<Exchange["contracts"]>>(() => Promise.resolve([]));
  const ask = apiWith(
    fakeExchange(
      [
        ["AAA", "1"],
        ["BBB", "1"],
      ],
      { contracts: first },
    ),
    fakeExchange([["CCC", "1"]], { id: "second", name: "Second", contracts: second }),
  );
  await sync(ask);
  expect([first.mock.calls, second.mock.calls]).toEqual([[["AAA"]], [["CCC"]]]);
  vi.setSystemTime(NOW + HOUR);
  await sync(ask);
  // The same coin: a bug is no answer to keep for a day.
  expect(first.mock.calls).toEqual([["AAA"], ["AAA"]]);
  expect((await errors(ask)).at(-1)).toEqual(["prices", "Something broke on the server"]);
});

it("without the prices what needs one keeps its value, in the balances and in Earn", async () => {
  const own = fakeExchange([["SOL", "10"]], {
    earn: () => Promise.resolve([{ protocol: "Savings", asset: "ETH", qty: decimal("1") }]),
  });
  bybitAnswers(wallets);
  await sync(apiWith(own));
  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ tickers: { status: 502, text: "<html>" } });
  await sync(apiWith(own));
  expect(await taken()).toEqual(["ok", "partial"]);
  // 10 × 105 + 4100.
  expect((await portfolio(apiWith(own)))?.totalUsd).toBe("5150");
  expect(await assets(apiWith(own))).toEqual(["ETH 1 same stale", "SOL 10 same stale"]);
});

it("an exchange of balances alone does not hold back the trades of the other, nor the PnL", async () => {
  bybitAnswers(wallets);
  const ask = withBybit(fakeExchange([["SOL", "10"]]));
  await sync(ask);
  expect(Assets.parse(await (await ask("GET", "assets")).json()).historyComplete).toBe(true);
  expect((await ask("POST", "snapshots/count")).status).toBe(200);
  const [snapshot] = await db().select().from(snapshots);
  expect(snapshot?.pnl).not.toBeNull();
});

it("one refused by country is worth a new call, and the last one has the other", async () => {
  bybitAnswers(wallets);
  await sync(withBybit(fakeExchange([["USDT", "5"]])));
  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ ...wallets, unified: COUNTRY_BLOCK });
  const ask = withBybit(fakeExchange([["USDT", "50"]]));
  expect((await ask("POST", "sync")).status).toBe(503);
  expect(await taken()).toEqual(["ok"]);
  expect(await (await ask("POST", "sync?final=true")).json()).toEqual({ exchanges: 2 });
  expect(await taken()).toEqual(["ok", "partial"]);
  // Bybit's 10,000 as they were, and 50.
  expect((await portfolio(ask))?.totalUsd).toBe("10050");
});

it("a history refused by country is worth a new call, and the last one tells of it", async () => {
  bybitAnswers({ ...wallets, trades: COUNTRY_BLOCK });
  const ask = withBybit(fakeExchange([]));
  await ask("POST", "sync");
  expect((await ask("POST", "sync/history?exchange=0")).status).toBe(503);
  expect((await errors(ask))[0]).toEqual(["bybit", null]);
  expect((await ask("POST", "sync/history?exchange=0&final=true")).status).toBe(204);
  const refused = "Bybit refused the country the request came from";
  expect((await errors(ask))[0]).toEqual(["bybit", refused]);
  expect((await ask("POST", "sync/history?exchange=2")).status).toBe(404);
  expect((await ask("POST", "sync/history")).status).toBe(404);
});

it("a history that broke leaves the snapshot and the other exchange as they are", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  bybitAnswers(wallets);
  const ask = withBybit(fakeExchange([["USDT", "50"]], { trades: broken }));
  await sync(ask);
  expect(await taken()).toEqual(["ok"]);
  expect((await portfolio(ask))?.totalUsd).toBe("10050");
  expect(await errors(ask)).toEqual([
    ["bybit", null],
    ["fake", "Something broke on the server"],
    ["prices", null],
  ]);
});

it("the same trade ID on two exchanges is two trades, and the average is of both", async () => {
  bybitAnswers({});
  const other = { trades: historyOf(fill({ priceUsd: decimal("3000") })) };
  const ask = apiWith(
    fakeExchange([["ETH", "1"]], { trades: historyOf(fill()) }),
    fakeExchange([["ETH", "1"]], { ...other, id: "second", name: "Second" }),
  );
  await sync(ask);
  const { trades } = Trades.parse(await (await ask("GET", "trades")).json());
  expect(trades.map(({ source, priceUsd }) => [source, priceUsd])).toEqual([
    ["second", "3000"],
    ["fake", "2000"],
  ]);
  expect(await costs(ask)).toEqual(["ETH 2 at 2500"]);
});

it("a coin moved to another exchange keeps its average, though the first is disconnected", async () => {
  bybitAnswers(wallets);
  await sync(apiWith(fakeExchange([["ETH", "1"]], { trades: historyOf(fill()) })));
  vi.setSystemTime(NOW + HOUR);
  const second = { id: "second", name: "Second", trades: historyOf<Fill>() };
  const ask = apiWith(fakeExchange([["ETH", "1"]], second));
  await sync(ask);
  expect(await assets(ask)).toEqual(["ETH 1 same"]);
  expect(await costs(ask)).toEqual(["ETH 1 at 2000"]);
  expect((await status(ask)).map(({ source }) => source)).toEqual(["second", "prices"]);
});

it("a fee in a coin the market does not know is nothing; without the prices the trade waits", async () => {
  const fee = { feeQty: decimal("2"), feeAsset: "FAKECOIN" };
  const own = fakeExchange([], { trades: historyOf(fill(fee)) });
  const ask = apiWith(own);
  const fees = async () =>
    Trades.parse(await (await ask("GET", "trades")).json()).trades.map(({ feeUsd }) => feeUsd);

  bybitAnswers({ tickers: { status: 502, text: "<html>" } });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await sync(ask);
  expect(await fees()).toEqual([]);
  expect((await errors(ask))[0]).toEqual(["fake", "Bybit answered HTTP 502"]);

  vi.setSystemTime(NOW + HOUR);
  const list = [{ symbol: "FAKECOINUSDT", lastPrice: "0.5" }];
  bybitAnswers({ tickers: { retCode: 0, result: { list } } });
  await sync(ask);
  expect(await fees()).toEqual(["1"]);
  expect((await errors(ask))[0]).toEqual(["fake", null]);

  const other = fakeExchange([], { id: "second", trades: historyOf(fill(fee)) });
  bybitAnswers(wallets);
  await sync(apiWith(other));
  expect(await fees()).toEqual(["0", "1"]);
});

it("a history that is put off is no error until it has been for hours, of trades too", async () => {
  bybitAnswers({});
  const ask = apiWith(fakeExchange([], { trades: busy }));
  for (const [hours, message] of [
    [0, null],
    [2, null],
    [3, "Trades have not loaded for hours: Fake put them off"],
  ] as const) {
    vi.setSystemTime(NOW + hours * HOUR);
    await sync(ask);
    expect((await errors(ask))[0]).toEqual(["fake", message]);
  }
});

it("the moves of an exchange say whose they are", async () => {
  bybitAnswers({});
  const move = {
    kind: "deposit",
    externalId: "1",
    asset: "ETH",
    qty: decimal("1"),
    feeQty: decimal("0"),
    chain: "FAKENET",
    address: null,
    txId: null,
    state: "done",
    at: NOW - HOUR,
  } as const;
  const ask = withBybit(fakeExchange([], { moves: historyOf(move) }));
  await sync(ask);
  const { moves, history } = Moves.parse(await (await ask("GET", "moves")).json());
  expect(moves).toMatchObject([{ exchange: "Fake", chain: "FAKENET" }]);
  expect(history).toEqual({ complete: true, syncedTo: NOW });
});

it("without exchanges the manual balances are counted at the open prices, and no request is signed", async () => {
  await db().insert(coins).values({ symbol: "ETH", listedAt: NOW });
  const added = await api("POST", "balances", { place: "Cold wallet", asset: "ETH", qty: "2" });
  expect(added.status).toBe(204);
  bybitAnswers(wallets);
  const ask = apiWith();
  expect(await sync(ask)).toBe(200);
  expect((await portfolio(ask))?.totalUsd).toBe("8200");
  expect(await taken()).toEqual(["ok"]);
  expect([askedInAll(), askedFor("tickers").length, askedFor("key").length]).toEqual([1, 1, 0]);
  expect(askedFor("tickers")[0]?.headers.get("X-BAPI-API-KEY")).toBeNull();
  expect(await status(ask)).toMatchObject([{ source: "prices", lastOkAt: NOW, error: null }]);
  // There is no history to wait for.
  expect(Assets.parse(await (await ask("GET", "assets")).json()).historyComplete).toBe(true);
  expect(Moves.parse(await (await ask("GET", "moves")).json()).history).toEqual({
    complete: true,
    syncedTo: null,
  });
});

it("a first snapshot of nothing but what has no price now waits for the prices", async () => {
  await db().insert(coins).values({ symbol: "ETH", listedAt: NOW });
  await api("POST", "balances", { place: "Cold wallet", asset: "ETH", qty: "2" });
  bybitAnswers({ tickers: { status: 502, text: "<html>" } });
  await sync(apiWith());
  expect(await taken()).toEqual([]);
  bybitAnswers(wallets);
  await sync(apiWith());
  expect(await taken()).toEqual(["ok"]);
});

it("the name of an exchange is free for a manual balance once it is disconnected", async () => {
  await db().insert(coins).values({ symbol: "ETH", listedAt: NOW });
  const balance = { place: "Bybit", asset: "ETH", qty: "2" };
  expect((await withBybit()("POST", "balances", balance)).status).toBe(422);
  expect((await apiWith()("POST", "balances", balance)).status).toBe(204);
});

it("the reason of a partial snapshot is not replaced by an error of a history", async () => {
  bybitAnswers({});
  const more = { trades: failing };
  await sync(apiWith(fakeExchange([["USDT", "1"]])));
  vi.setSystemTime(NOW + HOUR);
  const down = apiWith(fakeExchange(new SourceError("Fake did not answer"), more));
  await sync(down);
  expect((await errors(down))[0]).toEqual(["fake", "Fake did not answer"]);
  vi.setSystemTime(NOW + 2 * HOUR);
  const up = apiWith(fakeExchange([["USDT", "1"]], more));
  await sync(up);
  expect((await errors(up))[0]).toEqual(["fake", "Trades did not come"]);
});

it("a call stops at what it has read, also when nothing of it is of use", async () => {
  bybitAnswers({});
  const trades = vi.fn<NonNullable<Exchange["trades"]>>((cursor, now) =>
    Promise.resolve({ rows: [], read: 60, cursor: `${cursor}.`, syncedTo: now, more: true }),
  );
  await sync(apiWith(fakeExchange([], { trades })));
  expect(trades).toHaveBeenCalledTimes(2);
});

it("without exchanges, wallets and manual balances there is no snapshot, but the list of coins", async () => {
  bybitAnswers(wallets);
  const ask = apiWith();
  expect(await sync(ask)).toBe(200);
  expect(await taken()).toEqual([]);
  expect((await db().select().from(coins)).length).toBeGreaterThan(0);
});

it("Bybit is connected by its two keys, and one alone is told of", async () => {
  expect(bybit({ ...env, BYBIT_API_KEY: "", BYBIT_API_SECRET: "" })).toBeNull();
  const half = bybit({ ...env, BYBIT_API_SECRET: "" });
  bybitAnswersAll(COUNTRY_BLOCK);
  await expect(half?.balances()).rejects.toThrow(
    "BYBIT_API_KEY and BYBIT_API_SECRET have to be set together",
  );
  expect(askedInAll()).toBe(0);
});
