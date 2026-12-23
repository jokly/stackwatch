import { env } from "cloudflare:workers";
import { StableIncome, Stables } from "@stackwatch/contract/stables";
import { Transfers } from "@stackwatch/contract/transfers";
import { decimal } from "@stackwatch/core/common/decimal";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loaded } from "../../test/rows.ts";
import { api } from "../../test/api.ts";
import { askTool } from "../../test/mcp.ts";
import { accounts, payouts, snapshotPositions, snapshots, transfers } from "../db/schema.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16, 12);
const db = () => drizzle(env.DB);

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  await loaded();
  await db().insert(accounts).values({ id: "0x1", type: "evm_wallet", name: "Main", createdAt: 1 });
});
afterEach(() => {
  vi.useRealTimers();
});

type Row = [
  accountId: string,
  asset: string,
  qty: string,
  valueUsd: string,
  protocol?: string | null,
];
async function taken(id: number, daysAgo: number, rows: Row[]) {
  await db()
    .insert(snapshots)
    .values({ id, takenAt: NOW - daysAgo * DAY - MINUTE, totalUsd: decimal("0"), status: "ok" });
  for (const [accountId, asset, qty, valueUsd, protocol = null] of rows)
    await db()
      .insert(snapshotPositions)
      .values({
        snapshotId: id,
        accountId,
        asset,
        type: protocol ? "deposit" : qty.startsWith("-") ? "loan" : "wallet",
        protocol,
        qty: decimal(qty),
        priceUsd: decimal(valueUsd).div(qty),
        valueUsd: decimal(valueUsd),
        stale: false,
      });
}
/** A payment half an hour past midnight, so many days ago. */
const paid = (feed: "flexible" | "byusdt", daysAgo: number, qty: string, principal: string) => ({
  accountId: feed === "byusdt" ? "bybit" : "bybit-earn",
  protocol: feed === "byusdt" ? "Easy Earn" : "Flexible Savings",
  externalId: `${feed} ${daysAgo} ${qty}`,
  asset: feed === "byusdt" ? "BYUSDT" : "USDT",
  qty: decimal(qty),
  principal: decimal(principal),
  at: NOW - daysAgo * DAY - 11.5 * HOUR,
});
const interestLoaded = () => loaded({ flexible: NOW - HOUR, byusdt: NOW - HOUR });

const ask = async (period = "1M") =>
  Stables.parse(await (await api("GET", `stables?period=${period}`)).json()).stables;
const moves = async () => Transfers.parse(await (await api("GET", "transfers")).json()).transfers;
const SKY = { accountId: "0x1", protocol: "Sky", asset: "sUSDS" };
const move = (change: object = {}) =>
  api("POST", "transfers", {
    deposit: SKY,
    direction: "in",
    qty: "50",
    at: NOW - 5 * DAY - MINUTE,
    ...change,
  });

/** Ten days of each kind of deposit, and dollars that lie idle. */
async function tenDays() {
  await taken(1, 10, [
    ["0x1", "sUSDS", "100", "100"],
    ["0x1", "USDC", "200", "200", "Aave"],
  ]);
  await taken(2, 0, [
    ["bybit", "BYUSDT", "1001", "1001"],
    ["bybit", "USDT", "40", "40"],
    ["bybit", "USDC", "-10", "-10"],
    ["bybit-earn", "USDT", "2000", "2000", "Flexible Savings"],
    ["bybit-earn", "SOL", "4", "420", "Flexible Savings"],
    ["0x1", "sUSDS", "149", "150.5"],
    ["0x1", "USDC", "200.4", "200.4", "Aave"],
  ]);
  await interestLoaded();
  for (let daysAgo = 0; daysAgo < 10; daysAgo += 1)
    await db()
      .insert(payouts)
      .values([
        paid("byusdt", daysAgo, "0.06", "1000"),
        paid("byusdt", daysAgo, "0.04", "999"),
        ...(daysAgo < 3 ? [paid("flexible", daysAgo, "0.1", "2000")] : []),
      ]);
}

it("what each deposit brought, what was put in is not income, and idle dollars are apart", async () => {
  await tenDays();
  expect((await move()).status).toBe(204);

  const stables = await ask();
  expect(stables).toMatchObject({
    totalUsd: "3381.9",
    depositsUsd: "3351.9",
    // 40 that lie there less 10 that are owed.
    idleUsd: "30",
    // 1.9 on 13254.5 dollar-days: the three below, without the one of three days.
    income: { usd: "1.9", apy: "0.053710878019", days: 10 },
  });
  expect(
    stables?.deposits.map((one) => [one.account, one.protocol, one.asset, one.days, one.income]),
  ).toEqual([
    ["Bybit Earn", "Flexible Savings", "USDT", 3, null],
    // 0.1 a day on 1000: 1.0001 ^ 365 − 1.
    ["Bybit", "Easy Earn", "BYUSDT", 10, { usd: "1", apy: "0.037172411303" }],
    // 0.4 on 200.2 × 10.
    ["Main", "Aave", "USDC", 10, { usd: "0.4", apy: "0.075644254389" }],
    // 150.5 − 100 − 50, on 100 × 10 + 50 × 5 + 0.25 × 10.
    ["Main", "Sky", "sUSDS", 10, { usd: "0.5", apy: "0.156825374224" }],
  ]);

  // The same numbers for Claude Code, whose period is 30 days when nobody says.
  const { stables: told } = await askTool("get_pnl");
  const { since: _since, ...income } = stables?.income ?? {};
  expect(told.income).toEqual(income);
  expect(told.deposits).toHaveLength(4);
  expect(told.deposits[3]).toEqual({
    protocol: "Sky",
    account: "Main",
    asset: "sUSDS",
    qty: "149",
    valueUsd: "150.5",
    stale: false,
    days: 10,
    income: { usd: "0.5", apy: "0.156825374224" },
  });
  const { stables: one } = await askTool("get_pnl", { asset: "susds" });
  expect(one.deposits).toHaveLength(1);
});

it("tells since when the income of all the time there is data of is", async () => {
  await tenDays();
  // Ten days are all there is: the same as of a month.
  const { since, ...month } = (await ask("1M"))?.income ?? {};
  expect((await ask("All"))?.income).toEqual({ ...month, since: Date.UTC(2026, 11, 6, 12) });
  expect(since).toBe(Date.UTC(2026, 11, 6, 12));
});

it("counts a week as seven days of interest, and the week of a deposit from its snapshots", async () => {
  await tenDays();
  await taken(3, 7, [["0x1", "sUSDS", "150", "150.2"]]);
  const stables = await ask("1W");
  expect(stables?.deposits.map((one) => [one.asset, one.days, one.income?.usd ?? null])).toEqual([
    ["USDT", 3, null],
    ["BYUSDT", 7, "0.7"],
    // It is in no snapshot of the week but the last one.
    ["USDC", 0, null],
    ["sUSDS", 7, "0.3"],
  ]);
});

it("a deposit closed before the period is not in it, and an end that is yet to come is now", async () => {
  await taken(1, 0, [["bybit", "BYUSDT", "1001", "1001"]]);
  await interestLoaded();
  for (let daysAgo = 0; daysAgo < 10; daysAgo += 1)
    await db()
      .insert(payouts)
      .values([
        paid("byusdt", daysAgo, "0.1", "1000"),
        ...(daysAgo > 7 ? [paid("flexible", daysAgo, "0.1", "2000")] : []),
      ]);
  expect((await ask("1W"))?.deposits.map(({ asset }) => asset)).toEqual(["BYUSDT"]);
  expect(await ask("1M")).toMatchObject({
    deposits: [{ asset: "BYUSDT" }, { qty: "0", days: 10 }],
  });

  const { stables } = await askTool("get_pnl", { from: "2026-12-08", to: "2026-12-31" });
  // 8 to 16 December, and the last payment of the closed one on the 8th.
  expect(stables.income).toMatchObject({ usd: "1", days: 9 });
});

it("finds the start of a deposit of shares in another protocol, not of the ones in the wallet", async () => {
  await taken(1, 20, []);
  await taken(2, 15, [["0x1", "sUSDS", "50", "50"]]);
  await taken(3, 10, [["0x1", "sUSDS", "100", "100", "Morpho"]]);
  await taken(4, 0, [["0x1", "sUSDS", "100", "101", "Morpho"]]);
  expect((await ask())?.deposits).toMatchObject([
    { protocol: "Morpho", days: 10, income: { usd: "1" } },
  ]);
});

it("says that the history of interest is loading, not that there is no income", async () => {
  await taken(1, 0, [["bybit", "BYUSDT", "1001", "1001"]]);
  await loaded({ byusdt: NOW - 60 * DAY });
  expect(await ask()).toMatchObject({ income: null, deposits: [{ days: null, income: null }] });
});

it("before the first snapshot there are no stablecoins to tell of", async () => {
  expect(await ask()).toBeNull();
  expect((await askTool("get_pnl")).stables).toBeNull();
  expect((await api("GET", "stables?period=2D")).status).toBe(400);
});

it("writes down what was put in, in the coin that was paid, and deletes it", async () => {
  await tenDays();
  await move({ direction: "out", qty: "20.5" });
  const [written] = await moves();
  expect(written).toEqual({
    id: 1,
    account: "Main",
    protocol: "Sky",
    asset: "sUSDS",
    direction: "out",
    qty: "20.5",
    paidIn: "USDS",
    at: NOW - 5 * DAY - MINUTE,
    url: null,
    counted: true,
  });
  expect((await api("DELETE", "transfers/1")).status).toBe(204);
  expect(await db().select().from(transfers)).toEqual([]);
  expect((await api("DELETE", "transfers/1")).status).toBe(404);
});

it("says what is wrong with each value, and refuses a deposit Bybit tells of itself", async () => {
  await tenDays();
  const wrong = await move({
    deposit: { ...SKY, asset: "USDC" },
    qty: "0",
    at: NOW + DAY,
  });
  expect(wrong.status).toBe(422);
  expect(await wrong.json()).toMatchObject({
    fields: {
      deposit: "There has been no such deposit in the snapshots",
      qty: "Enter an amount above zero",
      at: expect.any(String),
    },
  });
  const ofBybit = await move({
    deposit: { accountId: "bybit", protocol: "Easy Earn", asset: "BYUSDT" },
  });
  expect(await ofBybit.json()).toMatchObject({
    fields: { deposit: "The exchange tells the income of this deposit itself" },
  });
  expect(await moves()).toEqual([]);
});

it("what a wallet had is not lost when the last snapshot is without the wallet", async () => {
  for (const id of ["evm:0x2", "evm:0x3"])
    await db().insert(accounts).values({ id, type: "evm_wallet", name: id, createdAt: 2 });
  await taken(1, 10, [
    ["evm:0x2", "USDC", "200", "200", "Aave"],
    ["evm:0x3", "USDC", "100", "100", "Aave"],
  ]);
  // Disconnected. The other one is there, and its deposit is not: nobody wrote down where it went.
  await taken(2, 0, [["evm:0x3", "ETH", "1", "3000"]]);

  const stables = await ask();
  expect(stables?.income?.usd).toBe("-100");
  expect(stables?.deposits.map(({ account }) => account)).toEqual(["evm:0x3"]);
});

it("a deposit begins with itself, not with a reward of the same coin there", async () => {
  await taken(1, 11, [["0x1", "ETH", "1", "3000"]]);
  const usdc = { accountId: "0x1", asset: "USDC", protocol: "Aave", priceUsd: decimal("1") };
  const row = (snapshotId: number, type: "deposit" | "reward", qty: string) => ({
    ...usdc,
    snapshotId,
    type,
    qty: decimal(qty),
    valueUsd: decimal(qty),
    stale: false,
  });
  await taken(2, 10, []);
  await taken(3, 0, []);
  await db()
    .insert(snapshotPositions)
    .values([row(2, "reward", "5"), row(2, "deposit", "100"), row(3, "deposit", "101")]);
  expect((await ask())?.deposits).toMatchObject([{ days: 10, income: { usd: "1" } }]);
});

/** A bar of protocols alone. */
const grew = (day: string, usd: string | null) => ({
  day,
  usd,
  paidUsd: "0",
  grownUsd: usd ?? "0",
});

it("tells the income of each day from the first snapshot on, a loss of a protocol too", async () => {
  await taken(1, 3, [["0x1", "USDC", "1000", "1000", "Aave"]]);
  await taken(2, 2, [["0x1", "USDC", "1001", "1001", "Aave"]]);
  await taken(3, 1, [["0x1", "USDC", "1000.5", "1000.5", "Aave"]]);
  await taken(4, 0, [["0x1", "USDC", "1002", "1002", "Aave"]]);
  const answer = await (await api("GET", "stables/income?period=1W")).json();
  expect(StableIncome.parse(answer).income).toEqual({
    unit: "day",
    // The first day has one snapshot only, the last one is up to now.
    bars: [
      grew("2026-12-13", null),
      grew("2026-12-14", "1"),
      grew("2026-12-15", "-0.5"),
      grew("2026-12-16", "1.5"),
    ],
    untold: [],
  });
});

it("has no income by day before the first snapshot", async () => {
  const answer = await (await api("GET", "stables/income?period=1M")).json();
  expect(StableIncome.parse(answer).income).toBeNull();
});
