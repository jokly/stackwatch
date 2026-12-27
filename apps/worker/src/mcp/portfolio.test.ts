import { env } from "cloudflare:workers";
import { Assets } from "@stackwatch/contract/assets";
import { Portfolio } from "@stackwatch/contract/portfolio";
import { Status } from "@stackwatch/contract/status";
import { decimal } from "@stackwatch/core/common/decimal";
import { drizzle } from "drizzle-orm/d1";
import { expect, it } from "vitest";
import { api } from "../../test/api.ts";
import { askTool } from "../../test/mcp.ts";
import { loaded, traded } from "../../test/rows.ts";
import { accounts, snapshotPositions, snapshots, syncState } from "../db/schema.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16, 12, 5);

const db = () => drizzle(env.DB);
const rest = async (path: string) => (await api("GET", path)).json();

const position = (accountId: string, asset: string, qty: string, price: string | null) => ({
  snapshotId: 2,
  accountId,
  asset,
  type: qty.startsWith("-") ? ("loan" as const) : ("wallet" as const),
  qty: decimal(qty),
  priceUsd: price === null ? null : decimal(price),
  valueUsd: price === null ? null : decimal(qty).times(decimal(price)),
  stale: accountId === "bybit",
});

/** 3 SOL in two places, a debt, a coin without a price; Bybit did not answer the last time. */
async function portfolio() {
  const createdAt = Date.now() + DAY;
  await db().insert(accounts).values({ id: "cash", type: "manual", name: "Cash", createdAt });
  await loaded({ trades: NOW });
  await db()
    .insert(syncState)
    .values({
      source: "bybit",
      lastOkAt: NOW,
      lastError: "Bybit did not answer",
      lastErrorAt: NOW + HOUR,
    });
  await db()
    .insert(snapshots)
    .values([
      { id: 1, takenAt: NOW - DAY, totalUsd: decimal("250"), status: "ok" },
      { id: 2, takenAt: NOW, totalUsd: decimal("300"), status: "partial" },
    ]);
  await db()
    .insert(snapshotPositions)
    .values([
      position("bybit", "GIFT", "7", null),
      position("bybit", "SOL", "2", "100.000000000000000001"),
      position("bybit", "USDT", "-50", "1"),
      position("cash", "SOL", "1", "100"),
      position("cash", "USDT", "50", "1"),
    ]);
}

it("the summary has the numbers of the dashboard and how the sources are", async () => {
  await portfolio();
  // 3 SOL for 150: a gain of 100 a day ago and of 150 now.
  await traded(NOW - 2 * DAY, "buy", "3", "50", "SOL");
  await db()
    .insert(snapshotPositions)
    .values({
      ...position("cash", "SOL", "3", "83.333333333333333333"),
      snapshotId: 1,
      valueUsd: decimal("250"),
    });
  const summary = await askTool("get_portfolio_summary");

  expect(summary).toMatchObject({
    portfolio: {
      takenAt: "2026-12-16T12:05:00.000Z",
      status: "partial",
      totalUsd: "300",
      earned: { "24h": { usd: "50.000000000000000002", ratio: "0.2" }, "7d": null },
      unpriced: ["GIFT"],
    },
    sources: [
      {
        source: "bybit",
        lastOkAt: "2026-12-16T12:05:00.000Z",
        error: { message: "Bybit did not answer", at: "2026-12-16T13:05:00.000Z" },
        key: null,
      },
      { source: "prices", name: "Prices", lastOkAt: null, error: null, history: null, key: null },
    ],
  });
  const shown = Portfolio.parse(await rest("portfolio")).portfolio;
  const { investedUsd: _invested, ...pnl } = shown?.pnl ?? {};
  expect(summary.portfolio.pnl).toEqual(pnl);
  expect(summary.portfolio).toMatchObject({
    totalUsd: shown?.totalUsd,
    earned: shown?.earned,
    historyComplete: shown?.historyComplete,
    byAsset: shown?.byAsset,
    byAccount: shown?.byAccount.map((part) => ({ ...part, account: part.account.name })),
    unpriced: shown?.unpriced,
  });
  const { sources } = Status.parse(await rest("status"));
  expect(sources[0]?.history).toEqual({ complete: false, syncedTo: NOW });
  expect(summary.sources[0].history).toEqual({
    complete: false,
    syncedTo: "2026-12-16T12:05:00.000Z",
  });
});

it("the positions by asset are those of the dashboard", async () => {
  await portfolio();
  const { assets: shown } = Assets.parse(await rest("assets"));
  const { assets, ...snapshot } = await askTool("get_positions");

  expect(snapshot).toEqual({ takenAt: "2026-12-16T12:05:00.000Z", status: "partial" });
  expect(assets).toEqual(
    shown.map(({ averagePriceUsd: _average, unrealizedPnl: _pnl, ...holding }) => holding),
  );
  expect(assets[1]).toMatchObject({ asset: "SOL", qty: "3", valueUsd: "300.000000000000000002" });
});

it("the positions by account keep the places and the debts apart", async () => {
  await portfolio();
  const { accounts: places } = await askTool("get_positions", { group_by: "account" });
  const usdt = { asset: "USDT", priceUsd: "1" };
  expect(places).toMatchObject([
    {
      account: "Bybit",
      positions: [
        { asset: "GIFT", qty: "7", priceUsd: null, valueUsd: null, share: null },
        { asset: "SOL", qty: "2", valueUsd: "200.000000000000000002", stale: true },
        { ...usdt, type: "loan", qty: "-50", valueUsd: "-50", share: "-0.166666666666666667" },
      ],
    },
    {
      account: "Cash",
      positions: [
        { asset: "SOL", type: "wallet", qty: "1", valueUsd: "100", stale: false },
        { ...usdt, type: "wallet", qty: "50", share: "0.166666666666666667" },
      ],
    },
  ]);
});

it("only a wallet has parts, and not in a snapshot from before they were written down", async () => {
  const wallet = { id: "evm:0x1", type: "evm_wallet" as const, name: "Main" };
  await db()
    .insert(accounts)
    .values({ ...wallet, createdAt: Date.now() + 2 * DAY });
  await db()
    .insert(accounts)
    .values({ id: "bybit-earn", type: "exchange", name: "Bybit Earn", createdAt: NOW })
    .onConflictDoNothing();
  await portfolio();
  await db()
    .insert(snapshotPositions)
    .values([position("evm:0x1", "ETH", "1", "3000"), position("bybit-earn", "SOL", "1", "100")]);
  const { accounts: places } = await askTool("get_positions", { group_by: "account" });
  type Told = { account: string; kind: string; positions: { parts: unknown }[] };
  expect(
    places.map(({ account, kind, positions }: Told) => [
      account,
      kind,
      [...new Set(positions.map(({ parts }) => parts))],
    ]),
  ).toEqual(
    expect.arrayContaining([
      ["Bybit", "exchange", [null]],
      ["Bybit Earn", "exchange", [null]],
      ["Cash", "manual", [null]],
      ["Main", "wallet", [null]],
    ]),
  );
});

it("before the first snapshot there is nothing, and no error", async () => {
  expect((await askTool("get_portfolio_summary")).portfolio).toBeNull();
  const none = { takenAt: null, status: null };
  expect(await askTool("get_positions")).toEqual({ ...none, assets: [] });
  expect(await askTool("get_positions", { group_by: "account" })).toEqual({
    ...none,
    accounts: [],
  });
  expect(await askTool("get_history", { from: "2026-01-01" })).toEqual({ points: [], next: null });
});

async function taken(...rows: [at: string, usd: string, status?: "ok" | "partial"][]) {
  const [first, ...others] = rows.map(([at, usd, status = "ok"]) =>
    db()
      .insert(snapshots)
      .values({ takenAt: Date.parse(at), totalUsd: decimal(usd), status }),
  );
  if (first) await db().batch([first, ...others]);
}

it("the history is of the days asked for, whole, by the day or by the snapshot", async () => {
  await taken(
    ["2026-12-01T23:59:59Z", "1"],
    ["2026-12-02T00:00:00Z", "2"],
    ["2026-12-02T15:00:00Z", "3"],
    ["2026-12-04T10:00:00Z", "4", "partial"],
    ["2026-12-04T23:59:59Z", "5"],
    ["2026-12-05T00:00:00Z", "6"],
  );
  const asked = { from: "2026-12-02", to: "2026-12-04" };
  expect(await askTool("get_history", asked)).toEqual({
    points: [
      ["2026-12-02", "3"],
      ["2026-12-04", "5"],
    ],
    next: null,
  });
  expect(await askTool("get_history", { ...asked, granularity: "hour" })).toEqual({
    points: [
      ["2026-12-02T00:00Z", "2"],
      ["2026-12-02T15:00Z", "3"],
      ["2026-12-04T10:00Z", "4", "partial"],
      ["2026-12-04T23:59Z", "5"],
    ],
    next: null,
  });
  // 11:00 UTC: before the last snapshot of the day.
  const { points } = await askTool("get_history", {
    from: "2026-12-04",
    to: "2026-12-04T14:00+03:00",
  });
  expect(points).toEqual([["2026-12-04", "4", "partial"]]);
});

it("a long history comes in parts, every point once", async () => {
  const from = Date.parse("2026-12-01T00:05:00Z");
  const at = (hour: number) => new Date(from + hour * HOUR).toISOString();
  const point = (hour: number) => [`${at(hour).slice(0, 16)}Z`, `${hour}`];
  await taken(...Array.from({ length: 367 }, (_, i): [string, string] => [at(i), `${i}`]));

  const hours = { from: "2026-12-01", to: "2027-01-01", granularity: "hour" };
  const first = await askTool("get_history", hours);
  expect(first.points).toHaveLength(366);
  expect(first.points[0]).toEqual(point(0));
  expect(first.next).toBe(at(366));
  expect(await askTool("get_history", { ...hours, from: first.next })).toEqual({
    points: [point(366)],
    next: null,
  });
});
