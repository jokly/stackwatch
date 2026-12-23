import { env } from "cloudflare:workers";
import { Status } from "@stackwatch/contract/status";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loaded } from "../../test/rows.ts";
import { api, sync } from "../../test/api.ts";
import recorded from "../../test/bybit/earn.json";
import { askedFor, askedInAll, bybitAnswers, COUNTRY_BLOCK } from "../../test/bybit/fake.ts";
import { askTool } from "../../test/mcp.ts";
import wallets from "../../test/bybit/wallets.json";
import { histories, payouts, snapshotPositions, snapshots, trades } from "../db/schema.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16, 12);
const NO_RIGHT = { retCode: 10005, result: {} };
/** The cursor comes with the last page too: the next one is empty. */
const INTEREST = [recorded.interest, { retCode: 0, result: { list: [], nextPageCursor: null } }];
const db = () => drizzle(env.DB);

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  await loaded({ trades: NOW - HOUR });
});
afterEach(() => {
  vi.useRealTimers();
});

const loadedYesterday = () =>
  loaded({ flexible: NOW - DAY, onchain: NOW - DAY, byusdt: NOW - DAY });
/** So many syncs, an hour apart. */
async function hourly(times: number) {
  for (let i = 0; i < times; i += 1) {
    await sync();
    vi.setSystemTime(Date.now() + HOUR);
  }
}
const error = async () =>
  Status.parse(await (await api("GET", "status")).json()).sources[0]?.error?.message ?? null;
/** The latest snapshot: its status, total and what is in Earn. */
async function taken() {
  const all = await db().select().from(snapshots).orderBy(snapshots.id);
  const latest = all.at(-1);
  const rows = await db()
    .select()
    .from(snapshotPositions)
    .where(eq(snapshotPositions.snapshotId, latest?.id ?? 0));
  return [
    latest?.status,
    latest?.totalUsd.toFixed(),
    ...rows
      .filter(({ accountId }) => accountId === "bybit-earn")
      .map((row) =>
        [row.asset, row.type, row.protocol, row.qty.toFixed(), row.valueUsd?.toFixed()]
          .join(" ")
          .concat(row.stale ? " stale" : ""),
      )
      .toSorted(),
  ];
}
const paid = async () =>
  (await db().select().from(payouts).orderBy(payouts.id)).map((one) =>
    [one.protocol, one.asset, one.qty.toFixed(), one.principal.toFixed(), one.at].join(" "),
  );

const IN_EARN = [
  "SOL deposit Flexible Savings 4 420",
  "USDT deposit Flexible Savings 2000.5 2000.5",
];

it("what is in Earn is in the snapshot, coins at the price of the market", async () => {
  bybitAnswers({ ...wallets, earn: recorded.earn });
  expect(await sync()).toBe(200);
  // 10000 on the other accounts, 2000.5 + 4 × 105 here.
  expect(await taken()).toEqual(["ok", "12420.5", ...IN_EARN]);
  const { accounts: places } = await askTool("get_positions", { group_by: "account" });
  expect(places).toContainEqual(
    expect.objectContaining({
      account: "Bybit Earn",
      positions: expect.arrayContaining([
        expect.objectContaining({ asset: "SOL", type: "deposit", protocol: "Flexible Savings" }),
      ]),
    }),
  );
});

it("Earn that does not answer keeps what was in it, and the balances are new", async () => {
  bybitAnswers({ ...wallets, earn: recorded.earn });
  await sync();
  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ unified: wallets.unified, tickers: wallets.tickers, earn: NO_RIGHT });
  expect(await sync()).toBe(200);
  // 6000 − 400 in Unified, nothing in Funding any more.
  expect(await taken()).toEqual(["partial", "8020.5", ...IN_EARN.map((one) => `${one} stale`)]);
  expect(await error()).toBe("Bybit Earn: the API key has no permission for this (10005)");
});

it("a key without the right to Earn gets a first snapshot, marked as partial", async () => {
  bybitAnswers({ ...wallets, earn: NO_RIGHT, yields: NO_RIGHT });
  await sync();
  expect(await taken()).toEqual(["partial", "10000"]);
  expect(await error()).toBe("Bybit Earn: the API key has no permission for this (10005)");
});

it("Earn refused by country is worth a new call, as the balances are", async () => {
  bybitAnswers({ ...wallets, earn: COUNTRY_BLOCK });
  expect(await sync()).toBe(503);
  expect(await db().select().from(snapshots)).toEqual([]);
});

it("takes the interest of a day once, all feeds in a sync: what is paid, and on how much", async () => {
  await loadedYesterday();
  bybitAnswers({ yields: recorded.yields, interest: INTEREST });
  await hourly(1);
  const all = [
    "Flexible Savings USDT 0.08 2000 1797381000000",
    "Easy Earn BYUSDT 0.04 1000.06 1797380000000",
    "Easy Earn BYUSDT 0.06 1000 1797380000000",
  ];
  expect(await paid()).toEqual(all);
  const [asked] = askedFor("interest");
  expect(asked?.url).toBe(
    `https://bybit.test/v5/account/transaction-log?accountType=UNIFIED&currency=BYUSDT&type=BYUSDT_INTEREST&startTime=${NOW - 2 * DAY}&endTime=${NOW}&limit=50`,
  );

  // For the rest of the day there is nothing to ask for, the next day the same comes again.
  bybitAnswers({ yields: recorded.yields, interest: INTEREST });
  await hourly(1);
  expect(askedFor("yields").length + askedFor("interest").length).toBe(0);
  vi.setSystemTime(NOW + DAY);
  await hourly(3);
  expect(askedFor("yields")).toHaveLength(1);
  expect(await paid()).toEqual(all);
});

it("the first load takes a part at a time, and a feed that fails does not stop the others", async () => {
  bybitAnswers({ yields: NO_RIGHT });
  await hourly(1);
  expect(askedFor("yields")).toHaveLength(1);
  const part = askedFor("yieldsOnChain").length;
  expect(part).toBeGreaterThan(1);
  await hourly(1);
  expect(askedFor("yieldsOnChain")).toHaveLength(2 * part);
  // It goes on from where the last part ended.
  const ends = askedFor("yieldsOnChain").map(({ url }) => new URL(url).searchParams);
  expect(Number(ends[part]?.get("startTime"))).toBe(Number(ends[part - 1]?.get("endTime")) - DAY);
  expect(askedFor("interest")).toEqual([]);
  expect(await error()).toBe("Bybit Earn: the API key has no permission for this (10005)");
});

it("interest that did not come changes neither the balances nor the trades, nor the other way", async () => {
  await loaded({ flexible: NOW, onchain: NOW, byusdt: NOW - DAY });
  bybitAnswers({ ...wallets, interest: { status: 502, text: "<html>" } });
  await sync();
  expect(await taken()).toEqual(["ok", "10000"]);
  expect(await error()).toBe("Bybit answered HTTP 502");

  bybitAnswers({ trades: { status: 502, text: "<html>" }, interest: INTEREST });
  await sync();
  expect(await db().select().from(trades)).toEqual([]);
  expect(await paid()).toHaveLength(2);
});

it("asks for nothing more of a day: the trades, two wallets, two of Earn and three of moves", async () => {
  await loaded({ flexible: NOW, onchain: NOW, byusdt: NOW });
  await loaded({ moves: NOW });
  bybitAnswers({});
  await sync();
  // With the tickers for the daily list of coins, without the key.
  expect(askedInAll()).toBe(9);
});

it("the interest waits while the trades take all the requests a call has", async () => {
  await db().delete(histories);
  bybitAnswers({});
  await sync();
  expect(askedFor("trades").length).toBeGreaterThan(1);
  expect(askedFor("yields")).toEqual([]);
});
