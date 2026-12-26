import { env } from "cloudflare:workers";
import { AssetDetail, Assets } from "@stackwatch/contract/assets";
import { Stables } from "@stackwatch/contract/stables";
import { Status } from "@stackwatch/contract/status";
import { Wallets } from "@stackwatch/contract/wallets";
import type { Chain } from "@stackwatch/core/assets/chain";
import { decimal } from "@stackwatch/core/common/decimal";
import type { HeldToken } from "@stackwatch/core/wallets/wallet";
import { drizzle } from "drizzle-orm/d1";
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loaded } from "../../test/rows.ts";
import { api, sync } from "../../test/api.ts";
import executions from "../../test/bybit/executions.json";
import { bybitAnswers, bybitAnswersAll, COUNTRY_BLOCK } from "../../test/bybit/fake.ts";
import { askTool } from "../../test/mcp.ts";
import { askedOfZerion, CROWDED, refused, zerionAnswers } from "../../test/zerion/fake.ts";
import { apiReading, fakeWallets } from "../../test/wallets/fake.ts";
import recorded from "../../test/zerion/positions.json";
import { snapshotPositions, snapshots, unmatchedTransactions } from "../db/schema.ts";
import { d1FoundTransfers } from "../db/transfers.ts";
import worker from "../index.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16, 12);
const MAIN = "0xAbCdef0123456789aBCDEF0123456789abCDef01";
const COLD = "0x2222222222222222222222222222222222222222";
const main = MAIN.toLowerCase();
const db = () => drizzle(env.DB);

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  // The history was checked up to an hour ago: one window is left to ask for.
  await loaded({ trades: NOW - HOUR });
});
afterEach(() => {
  vi.useRealTimers();
});

const add = (address: string, name = "") => api("POST", "wallets", { address, name });
const list = async () => Wallets.parse(await (await api("GET", "wallets")).json());
const error = async (source = "zerion", ask: ReturnType<typeof apiReading> = api) =>
  Status.parse(await (await ask("GET", "status")).json()).sources.find(
    (one) => one.source === source,
  )?.error?.message ?? null;
const positionsAsked = () => askedOfZerion().filter(({ url }) => url.includes("/positions/"));
/** 100 USDT on Bybit. */
const onBybit = () =>
  bybitAnswers({
    funding: { retCode: 0, result: { balance: [{ coin: "USDT", walletBalance: "100" }] } },
  });
/** Of the sources: the next sync is an hour later. */
async function syncAfterAnHour() {
  vi.setSystemTime(Date.now() + HOUR);
  expect(await sync()).toBe(200);
  return taken();
}
/** The latest snapshot: its status, total and positions. */
async function taken() {
  const latest = (await db().select().from(snapshots).orderBy(snapshots.id)).at(-1);
  const rows = await db()
    .select()
    .from(snapshotPositions)
    .where(eq(snapshotPositions.snapshotId, latest?.id ?? 0));
  return {
    status: latest?.status,
    totalUsd: latest?.totalUsd.toFixed(),
    positions: rows
      .map((row) =>
        [row.accountId, row.asset, row.type, row.protocol, row.qty.toFixed(), row.valueUsd]
          .join(" ")
          .concat(row.stale ? " stale" : ""),
      )
      .toSorted(),
  };
}
const price = (coin: string, usd: string) => ({
  symbol: `${coin}USDT`,
  lastPrice: usd,
  usdIndexPrice: usd,
});
/** A coin of a wallet, all its value in one verified token. */
const holding = (valueUsd: number | string) => {
  const [usdc] = recorded.data;
  const attributes = {
    ...usdc?.attributes,
    quantity: { numeric: String(valueUsd) },
    value: valueUsd,
  };
  return { data: [{ ...usdc, attributes }] };
};

it("one address is one wallet, whatever its letters", async () => {
  expect((await add(MAIN, " Main ")).status).toBe(204);
  vi.setSystemTime(NOW + 1);
  expect((await add(COLD)).status).toBe(204);
  const again = await add(main);
  expect([again.status, await again.json()]).toEqual([
    422,
    {
      error: "This address is in the list already: Main",
      fields: { address: "This address is in the list already: Main" },
    },
  ]);
  expect(await list()).toEqual({
    source: "Zerion",
    chains: expect.arrayContaining(["Ethereum", "Base"]),
    missing: null,
    wallets: [
      { accountId: `evm:${main}`, address: MAIN, name: "Main" },
      { accountId: `evm:${COLD}`, address: COLD, name: "0x2222…2222" },
    ],
  });
});

it("a private key is refused and not repeated", async () => {
  const secret = `0x${"ab".repeat(32)}`;
  const response = await add(secret);
  expect(response.status).toBe(400);
  expect(await response.text()).not.toContain(secret);
  expect((await list()).wallets).toEqual([]);
});

it("every token is in the snapshot once, under the name of its contract", async () => {
  await add(MAIN, "Main");
  onBybit();
  zerionAnswers({ [main]: recorded });

  expect(await syncAfterAnHour()).toEqual({
    status: "ok",
    // 100 on Bybit + 150.5 + 900 + 99 + 1250 + 1000 − 200 + 15 + 7.
    totalUsd: "3321.5",
    positions: [
      "bybit USDT wallet  100 100",
      `evm:${main} ETH wallet  0.3 900`,
      `evm:${main} MORPHO reward Merkl 10 15`,
      // It only calls itself so.
      `evm:${main} USDC (0xbad0…0bad) wallet  7 7`,
      `evm:${main} USDC deposit Superform 1250 1250`,
      `evm:${main} USDC loan Morpho -200 -200`,
      `evm:${main} USDC wallet  150.5 150.5`,
      `evm:${main} cbBTC deposit Morpho 0.01 1000`,
      `evm:${main} sUSDS wallet  90 99`,
    ],
  });
  expect(await error()).toBeNull();
  const [request, ...others] = positionsAsked();
  expect(others).toEqual([]);
  expect(Object.fromEntries(new URL(request?.url ?? "").searchParams)).toEqual({
    "filter[positions]": "no_filter",
    "filter[chain_ids]": expect.stringContaining("ethereum,base"),
    "filter[trash]": "only_non_trash",
    currency: "usd",
  });
  // By `printf test-key: | base64`.
  expect(request?.headers.get("Authorization")).toBe("Basic dGVzdC1rZXk6");
});

/** What each position of the latest snapshot is made of. */
const kept = () =>
  db()
    .select({
      asset: snapshotPositions.asset,
      protocol: snapshotPositions.protocol,
      parts: snapshotPositions.parts,
    })
    .from(snapshotPositions)
    .where(sql`${snapshotPositions.snapshotId} = (select max(${snapshots.id}) from ${snapshots})`)
    .orderBy(snapshotPositions.accountId, snapshotPositions.asset, snapshotPositions.type);

it("the chains and contracts of a position are kept, also while Zerion does not answer", async () => {
  await add(MAIN, "Main");
  onBybit();
  zerionAnswers({ [main]: recorded });
  await syncAfterAnHour();
  const before = await kept();
  expect(before).toContainEqual({ asset: "USDT", protocol: null, parts: null });
  expect(before).toContainEqual({
    asset: "ETH",
    protocol: null,
    parts: [
      { chain: "base", qty: decimal("0.2"), contract: null, receipt: null, receiptName: null },
      { chain: "ethereum", qty: decimal("0.1"), contract: null, receipt: null, receiptName: null },
    ],
  });

  zerionAnswers({ [main]: CROWDED });
  expect((await syncAfterAnHour()).status).toBe("partial");
  expect(await kept()).toEqual(before);
});

it("the dollars of a wallet are in Stables, and Claude Code sees the same positions", async () => {
  await add(MAIN, "Main");
  onBybit();
  zerionAnswers({ [main]: recorded });
  await syncAfterAnHour();

  const { stables } = Stables.parse(await (await api("GET", "stables?period=1M")).json());
  // 100 of USDT, 150.5 of USDC less 200 owed; the false USDC is no dollar.
  expect(stables).toMatchObject({ totalUsd: "1399.5", depositsUsd: "1349", idleUsd: "50.5" });
  expect(stables?.deposits.map((one) => [one.account, one.protocol, one.asset])).toEqual([
    ["Main", "Superform", "USDC"],
    ["Main", "Sky", "sUSDS"],
  ]);
  expect(await askTool("get_positions", { group_by: "account" })).toMatchObject({
    accounts: expect.arrayContaining([
      expect.objectContaining({
        account: "Main",
        positions: expect.arrayContaining([
          expect.objectContaining({ asset: "MORPHO", type: "reward", protocol: "Merkl" }),
          expect.objectContaining({ asset: "USDC", type: "loan", qty: "-200" }),
        ]),
      }),
    ]),
  });
});

/** Where a coin lies, by its card. */
const card = async (asset: string) =>
  AssetDetail.parse(await (await api("GET", `assets/${asset}`)).json()).positions.map((one) => [
    one.account.name,
    one.type,
    one.parts,
  ]);

it("the coin's card, Stables and Claude Code tell the chain and the contract", async () => {
  await add(MAIN, "Main");
  bybitAnswers({
    funding: { retCode: 0, result: { balance: [{ coin: "ETH", walletBalance: "1.5" }] } },
    tickers: { retCode: 0, result: { list: [price("ETH", "3000")] } },
  });
  zerionAnswers({ [main]: recorded });
  await syncAfterAnHour();

  const part = { name: null, url: null };
  expect(await card("ETH")).toEqual([
    ["Bybit", "wallet", null],
    [
      "Main",
      "wallet",
      [
        { ...part, chain: "Base", qty: "0.2" },
        { ...part, chain: "Ethereum", qty: "0.1" },
      ],
    ],
  ]);
  const base = "https://basescan.org/address";
  const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
  const mainnetUsdc = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
  const share = `0x${"5f".repeat(20)}`;
  const superform = [
    { chain: "Base", qty: "1000", name: "Share", url: `${base}/${share}` },
    { ...part, chain: "Ethereum", qty: "250", url: `https://etherscan.io/address/${mainnetUsdc}` },
  ];
  const cards = await card("USDC");
  expect(cards).toContainEqual(["Main", "deposit", superform]);
  expect(cards).toContainEqual([
    "Main",
    "loan",
    [{ ...part, chain: "Base", qty: "-200", url: `${base}/${usdc}` }],
  ]);

  const { stables } = Stables.parse(await (await api("GET", "stables?period=1M")).json());
  expect(stables?.deposits.map(({ protocol, parts }) => [protocol, parts])).toEqual([
    ["Superform", superform],
    [
      "Sky",
      [
        {
          ...part,
          chain: "Ethereum",
          qty: "90",
          url: "https://etherscan.io/address/0xa3931d71877c0e7a3148cb7eb4463524fec27fbd",
        },
      ],
    ],
  ]);

  const { accounts } = await askTool("get_positions", { group_by: "account" });
  expect(accounts).toMatchObject([
    { account: "Bybit", kind: "exchange", positions: [{ asset: "ETH", parts: null }] },
    { account: "Main", kind: "wallet" },
  ]);
  const told = accounts[1].positions.find(
    (one: { protocol: string | null }) => one.protocol === "Superform",
  );
  expect(told.parts).toEqual([
    {
      chain: "Base",
      qty: "1000",
      contract: usdc,
      contractUrl: `${base}/${usdc}`,
      receipt: share,
      receiptName: "Share",
      receiptUrl: `${base}/${share}`,
    },
    {
      chain: "Ethereum",
      qty: "250",
      contract: mainnetUsdc,
      contractUrl: `https://etherscan.io/address/${mainnetUsdc}`,
      receipt: null,
      receiptName: null,
      receiptUrl: null,
    },
  ]);
});

it("a coin of Bybit and of a wallet is one asset, the PnL is of what the trades bought", async () => {
  await add(MAIN, "Main");
  bybitAnswers({
    trades: [executions.firstPage, executions.lastPage],
    funding: { retCode: 0, result: { balance: [{ coin: "ETH", walletBalance: "1.5" }] } },
    tickers: { retCode: 0, result: { list: [price("ETH", "3000"), price("MNT", "50")] } },
  });
  zerionAnswers({ [main]: recorded });
  await syncAfterAnHour();

  const { assets } = Assets.parse(await (await api("GET", "assets")).json());
  expect(assets.find(({ asset }) => asset === "ETH")).toMatchObject({
    qty: "1.8",
    valueUsd: "5400",
    // The trades have 1.5 at 150: (3000 − 150) × 1.5.
    averagePriceUsd: "150",
    unrealizedPnl: { usd: "4275", ratio: "19" },
    tradesQty: null,
  });
});

/** Bybit with so much ETH; the trades add up to 1.5. */
const ethOnBybit = (qty: string, change: Parameters<typeof bybitAnswers>[0] = {}) =>
  bybitAnswers({
    trades: [executions.firstPage, executions.lastPage],
    funding: { retCode: 0, result: { balance: [{ coin: "ETH", walletBalance: qty }] } },
    tickers: { retCode: 0, result: { list: [price("ETH", "3000"), price("MNT", "50")] } },
    ...change,
  });
/** How much ETH there should be, when the dashboard warns of it. */
const warned = async () =>
  Assets.parse(await (await api("GET", "assets")).json()).assets.find(
    ({ asset }) => asset === "ETH",
  )?.tradesQty ?? null;

it("a wallet Zerion never gives does not hide that coins are missing on Bybit", async () => {
  await add(MAIN, "Main");
  ethOnBybit("0.5");
  zerionAnswers({ [main]: CROWDED });
  expect((await syncAfterAnHour()).status).toBe("partial");
  expect(await warned()).toBe("1.5");
});

it("coins are not missing when it is Bybit that did not answer", async () => {
  const failed = { retCode: 10006, result: {} };
  // Nothing on Bybit yet, then the trades come and the balances do not.
  bybitAnswers({});
  expect((await syncAfterAnHour()).status).toBe("ok");
  ethOnBybit("1.5", { unified: failed, funding: failed });
  expect((await syncAfterAnHour()).status).toBe("partial");
  expect(await warned()).toBeNull();
  // The key has no right to Earn, and never had.
  await env.DB.exec("DELETE FROM snapshot_positions");
  await env.DB.exec("DELETE FROM snapshots");
  ethOnBybit("0.5", { earn: { retCode: 10005, result: {} } });
  expect((await syncAfterAnHour()).status).toBe("partial");
  expect(await warned()).toBeNull();
});

/** The deposits of a month: protocol, quantity, income. */
async function income() {
  // The period ends before now, and a snapshot is never of this very moment.
  vi.setSystemTime(Date.now() + 1);
  const { stables } = Stables.parse(await (await api("GET", "stables?period=1M")).json());
  return stables?.deposits.map((one) => [one.protocol, one.qty, one.income?.usd]);
}

it("the income of a deposit stays when the wallet is emptied, and not when it is disconnected", async () => {
  const [, , , , , superform] = recorded.data;
  const deposit = (qty: string) => ({
    data: [
      {
        ...superform,
        attributes: {
          ...superform?.attributes,
          quantity: { numeric: qty },
          value: Number(qty),
          receipt: null,
        },
      },
    ],
  });
  await add(MAIN, "Main");
  onBybit();
  zerionAnswers({ [main]: deposit("10000") });
  await syncAfterAnHour();
  vi.setSystemTime(Date.now() + 24 * DAY);
  const out = {
    deposit: { accountId: `evm:${main}`, protocol: "Superform", asset: "USDC" },
    direction: "out",
    qty: "10040",
    at: Date.now(),
  };
  expect((await api("POST", "transfers", out)).status).toBe(204);
  zerionAnswers({ [main]: { data: [] } });
  await syncAfterAnHour();
  expect(await income()).toEqual([["Superform", "0", "40"]]);
  // It is as empty when Zerion does not answer.
  zerionAnswers({ [main]: CROWDED });
  await syncAfterAnHour();
  expect(await income()).toEqual([["Superform", "0", "40"]]);

  await api("DELETE", `wallets/evm:${main}`);
  await syncAfterAnHour();
  expect(await income()).toEqual([]);
  // Back, and not read yet.
  await add(MAIN, "Main");
  await syncAfterAnHour();
  expect(await income()).toEqual([]);
});

it("a source that fails leaves the numbers of the other one alone", async () => {
  await add(MAIN, "Main");
  onBybit();
  zerionAnswers({ [main]: holding(50) });
  await syncAfterAnHour();

  bybitAnswers({
    funding: { retCode: 0, result: { balance: [{ coin: "USDT", walletBalance: "200" }] } },
  });
  zerionAnswers({ [main]: CROWDED });
  expect(await syncAfterAnHour()).toEqual({
    status: "partial",
    totalUsd: "250",
    positions: ["bybit USDT wallet  200 200", `evm:${main} USDC wallet  50 50 stale`],
  });
  expect(await error("bybit")).toBeNull();

  bybitAnswersAll({ retCode: 10006, result: {} });
  zerionAnswers({ [main]: holding(70) });
  expect(await syncAfterAnHour()).toEqual({
    status: "partial",
    totalUsd: "270",
    positions: ["bybit USDT wallet  200 200 stale", `evm:${main} USDC wallet  70 70`],
  });
  expect(await error()).toBeNull();
});

it("a wallet that fails does not stop the others, also when it is new", async () => {
  await add(MAIN, "Main");
  await add(COLD, "Cold");
  onBybit();
  zerionAnswers({ [main]: holding(50), [COLD]: refused(500, "Oops") });
  expect(await syncAfterAnHour()).toEqual({
    status: "partial",
    totalUsd: "150",
    positions: ["bybit USDT wallet  100 100", `evm:${main} USDC wallet  50 50`],
  });
  expect(await error()).toBe("Cold: Zerion answered HTTP 500");
});

it("a wallet Zerion has to prepare is asked for once more", async () => {
  await add(MAIN);
  onBybit();
  const preparing = refused(503, "Preparing", { "Retry-After": "0" });
  zerionAnswers({ [main]: [preparing, holding(50)] });
  expect(await syncAfterAnHour()).toMatchObject({ status: "ok", totalUsd: "150" });
  expect(positionsAsked()).toHaveLength(2);
});

it.each([
  ["many share the address of Cloudflare", CROWDED, /write to api@zerion.io/],
  ["the limit is reached", refused(429, "Quota exceeded"), /limits on dashboard.zerion.io/],
  ["the key is wrong", refused(401, "Unauthorized"), /check ZERION_API_KEY/],
  ["the shape is another", { data: [{ attributes: { secret: 1234 } }] }, /another shape: data\.0/],
  ["a number is not one", holding("1234 USDC"), /another shape: data\.0\.attributes\.quantity/],
])("the status says what to do when %s", async (_, answer, message) => {
  await add(MAIN, "Main");
  await add(COLD, "Cold");
  onBybit();
  zerionAnswers({ [main]: answer, [COLD]: answer });
  await syncAfterAnHour();
  const said = await error();
  expect(said).toMatch(message);
  // The same for both, so it is not about one of them.
  expect(said).not.toContain("Main");
  expect(said).not.toContain("1234");
});

it("a disconnected wallet leaves the new snapshots, and comes back as it was", async () => {
  await add(MAIN, "Main");
  onBybit();
  zerionAnswers({ [main]: recorded });
  await syncAfterAnHour();
  zerionAnswers({ [main]: CROWDED });
  await syncAfterAnHour();
  const before = await db().$count(snapshotPositions);

  expect((await api("DELETE", `wallets/evm:${main}`)).status).toBe(204);
  expect((await api("DELETE", `wallets/evm:${main}`)).status).toBe(404);
  expect((await api("DELETE", "wallets/bybit")).status).toBe(404);
  zerionAnswers({});
  expect(await syncAfterAnHour()).toEqual({
    status: "ok",
    totalUsd: "100",
    positions: ["bybit USDT wallet  100 100"],
  });
  expect(askedOfZerion()).toEqual([]);
  expect(await db().$count(snapshotPositions)).toBe(before + 1);
  // Its last error is nobody's any more.
  expect(await error()).toBeNull();

  expect((await add(main, "Back")).status).toBe(204);
  expect((await list()).wallets).toEqual([
    { accountId: `evm:${main}`, address: main, name: "Back" },
  ]);
  zerionAnswers({ [main]: holding(50) });
  expect(await syncAfterAnHour()).toMatchObject({ status: "ok", totalUsd: "150" });
});

it("without a key no wallet can be added, and the ones there are carried over", async () => {
  const keyless = { ...env, ZERION_API_KEY: "" } as Env;
  const ask = (method: string, path: string, body?: object) =>
    worker.fetch(
      new Request(`https://stackwatch.test/api/${path}`, {
        method,
        headers: { Origin: "https://stackwatch.test", "Content-Type": "application/json" },
        ...(body && { body: JSON.stringify(body) }),
      }),
      keyless,
      {} as ExecutionContext,
    );
  onBybit();
  zerionAnswers({});
  expect((await ask("POST", "wallets", { address: MAIN, name: "" })).status).toBe(422);
  expect(await (await ask("GET", "wallets")).json()).toMatchObject({
    missing: expect.stringContaining("ZERION_API_KEY is not set"),
    wallets: [],
  });
  await ask("POST", "sync");
  expect(await taken()).toMatchObject({ status: "ok", totalUsd: "100" });

  await add(MAIN, "Main");
  zerionAnswers({ [main]: holding(50) });
  await syncAfterAnHour();
  vi.setSystemTime(Date.now() + HOUR);
  await ask("POST", "sync");
  expect(await taken()).toMatchObject({ status: "partial", totalUsd: "150" });
  expect(await error()).toMatch(/^ZERION_API_KEY is not set/);
});

it("Zerion is not asked by a call that Bybit has refused and that comes again", async () => {
  await add(MAIN);
  bybitAnswersAll(COUNTRY_BLOCK);
  zerionAnswers({ [main]: holding(50) });
  expect(await sync()).toBe(503);
  expect(askedOfZerion()).toEqual([]);
});

it("another source of wallets needs only its balances", async () => {
  const ask = apiReading(fakeWallets());
  expect((await ask("POST", "wallets", { address: MAIN, name: "Main" })).status).toBe(204);
  expect(await sync(ask)).toBe(200);
  expect(await taken()).toMatchObject({
    status: "ok",
    positions: [`evm:${main} COIN wallet  50 50`],
  });
  const { sources } = Status.parse(await (await ask("GET", "status")).json());
  expect(sources.find(({ source }) => source === "tracker")).toMatchObject({
    name: "Tracker",
    lastOkAt: NOW,
    error: null,
  });

  // As many as it takes to give up on a history that is too much even for the shortest window.
  for (let hour = 1; hour <= 12; hour++) {
    vi.setSystemTime(NOW + hour * HOUR);
    await sync(ask);
  }
  expect(await error("tracker", ask)).toBeNull();
});

it("a source that is not set up says so itself", async () => {
  const ask = apiReading(fakeWallets({ missing: "TRACKER_KEY is not set" }));
  const refusal = await ask("POST", "wallets", { address: MAIN, name: "" });
  expect([refusal.status, await refusal.json()]).toEqual([
    422,
    { error: "TRACKER_KEY is not set", fields: {} },
  ]);

  await add(MAIN, "Main");
  await sync(apiReading(fakeWallets()));
  vi.setSystemTime(NOW + HOUR);
  // Nothing at the address is not what it says.
  const unset = apiReading(
    fakeWallets({ missing: "TRACKER_KEY is not set", tokens: () => Promise.resolve([]) }),
  );
  await sync(unset);
  expect(await taken()).toMatchObject({ status: "partial", totalUsd: "50" });
  expect(await error("tracker", unset)).toBe("TRACKER_KEY is not set");
});

const bug = () => Promise.reject(new TypeError("0 of 1234 USD"));
it("a bug in the source of wallets is its own failure", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  await add(MAIN, "Main");
  const noHistory = apiReading(fakeWallets({ transactions: bug }));
  expect(await sync(noHistory)).toBe(200);
  expect(await error("tracker", noHistory)).toBe(
    "Transaction history: Something broke on the server",
  );
  expect(await taken()).toMatchObject({ status: "ok", totalUsd: "50" });

  vi.setSystemTime(NOW + HOUR);
  // A chain there is no record of.
  const chain = "nowhere" as Chain;
  const coins = await fakeWallets().tokens(MAIN);
  const tokens = () => Promise.resolve(coins.map((coin) => ({ ...coin, chain })));
  const elsewhere = apiReading(fakeWallets({ tokens }));
  expect(await sync(elsewhere)).toBe(200);
  expect(await error("tracker", elsewhere)).toBe("Something broke on the server");
  expect(await taken()).toMatchObject({ status: "partial", totalUsd: "50" });
  expect(logged.mock.calls.join()).toContain("tracker broke: TypeError");
  expect(logged.mock.calls.join()).not.toContain("1234");
});

it("a history the database does not take is a failure of its source, and the other wallets go on", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  onBybit();
  // The first one is broken for good; a sync looks through three.
  const addresses = ["1", "2", "3", "4"].map((digit) => `0x${digit.repeat(40)}`);
  for (const [i, address] of addresses.entries()) {
    vi.setSystemTime(NOW + i);
    await add(address, `W${i + 1}`);
  }
  const asked: string[] = [];
  const contract = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
  const ask = apiReading(
    fakeWallets({
      transactions: (address, { to }) => {
        asked.push(address);
        const hash = address === addresses[0] ? (undefined as unknown as string) : address;
        const moved = [{ contract, direction: "out" as const, qty: decimal("1234") }];
        return Promise.resolve([
          { chain: "base", hash, at: to, kind: "deposit", confirmed: true, moved },
        ]);
      },
    }),
  );
  const at = NOW + HOUR;
  vi.setSystemTime(at);
  expect(await sync(ask)).toBe(200);

  expect(await taken()).toMatchObject({ status: "ok", totalUsd: "200" });
  const { sources } = Status.parse(await (await ask("GET", "status")).json());
  expect(sources).toMatchObject([
    { source: "prices", lastOkAt: at, error: null },
    {
      source: "tracker",
      lastOkAt: null,
      error: { message: "W1: Transaction history: Something broke on the server" },
    },
  ]);
  expect(asked).toEqual(addresses.slice(0, 3));
  // Its history is asked for from the same place again, after the one that has not had its turn.
  expect(
    (await d1FoundTransfers(db()).wallets()).map(({ name, syncedTo }) => [name, syncedTo]),
  ).toEqual([
    ["W4", null],
    ["W1", null],
    ["W2", at],
    ["W3", at],
  ]);
  expect((await db().select().from(unmatchedTransactions)).map(({ txHash }) => txHash)).toEqual(
    addresses.slice(1, 3),
  );
  expect(logged.mock.calls.join()).toMatch(/tracker broke: .*\n\s+at /);
  expect(logged.mock.calls.join()).not.toContain("NOT NULL");
});

it("share tokens the database does not take are a failure of their source", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  onBybit();
  await add(MAIN, "Main");
  const [coin] = await fakeWallets().tokens(MAIN);
  const deposit = {
    ...coin,
    contract: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    type: "deposit",
    protocol: "Vault",
    receipt: {} as string,
  } as HeldToken;
  const ask = apiReading(fakeWallets({ tokens: () => Promise.resolve([deposit]) }));
  expect(await sync(ask)).toBe(200);
  expect(await taken()).toMatchObject({ status: "ok", totalUsd: "50" });
  expect(await error("prices", ask)).toBeNull();
  expect(await error("tracker", ask)).toBe("Something broke on the server");
});
