import { env, exports } from "cloudflare:workers";
import { Portfolio, PortfolioHistory } from "@stackwatch/contract/portfolio";
import { decimal } from "@stackwatch/core/common/decimal";
import { drizzle } from "drizzle-orm/d1";
import { expect, it } from "vitest";
import { loaded } from "../../test/rows.ts";
import { accounts, snapshotPositions, snapshots } from "../db/schema.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16, 12, 5);

const ask = (path: string) => exports.default.fetch(`https://stackwatch.test/api/${path}`);
const summary = async () => Portfolio.parse(await (await ask("portfolio")).json()).portfolio;
/** Each point as its time and value. */
async function line(period: string) {
  const answer = await (await ask(`portfolio/history?period=${period}`)).json();
  return PortfolioHistory.parse(answer).points.map(({ takenAt, totalUsd }) => [
    new Date(takenAt).toISOString().slice(0, 16),
    totalUsd,
  ]);
}

const db = () => drizzle(env.DB);
async function taken(...rows: [ago: number, usd: string, status?: "ok" | "partial"][]) {
  for (const [ago, usd, status = "ok"] of rows)
    await db()
      .insert(snapshots)
      .values({ takenAt: NOW - ago, totalUsd: decimal(usd), status });
}

/** The ID of the snapshot the positions are of. */
const LATEST = 99;
const position = (accountId: string, asset: string, value: string | null, stale = false) => ({
  snapshotId: LATEST,
  accountId,
  asset,
  type: value?.startsWith("-") ? ("loan" as const) : ("wallet" as const),
  qty: decimal("1"),
  priceUsd: null,
  valueUsd: value === null ? null : decimal(value),
  stale,
});

it("before the first snapshot there is no portfolio and no line", async () => {
  expect(await summary()).toBeNull();
  expect(await line("All")).toEqual([]);
});

it("the first snapshot has a total and nothing to compare it with", async () => {
  await taken([0, "1000"]);
  expect(await summary()).toEqual({
    totalUsd: "1000",
    earned: { "24h": null, "7d": null, "30d": null },
    earned24hParts: null,
    historyComplete: false,
    pnl: null,
    byKind: [],
    byAsset: [],
    otherAssets: null,
    byAccount: [],
    unpriced: [],
  });
  expect(await line("1W")).toEqual([["2026-12-16T12:05", "1000"]]);
});

it("gives the total, what was earned and its parts by asset and by account", async () => {
  await loaded();
  await db().insert(accounts).values({ id: "cash", type: "manual", name: "Cash", createdAt: NOW });
  await taken([30 * DAY, "2000"], [7 * DAY, "800"], [DAY + HOUR, "1"], [DAY, "1250"]);
  await db()
    .insert(snapshots)
    .values({ id: LATEST, takenAt: NOW, totalUsd: decimal("1000"), status: "partial" });
  await db()
    .insert(snapshotPositions)
    .values([
      position("bybit", "SOL", "900", true),
      position("bybit", "GIFT", null, true),
      position("bybit", "USDT", "-150", true),
      position("cash", "USDT", "250"),
    ]);

  const nothing = expect.objectContaining({ usd: "0", ratio: "0" });
  expect(await summary()).toEqual({
    totalUsd: "1000",
    // The total has moved, but by no trade or income there is.
    earned: { "24h": nothing, "7d": nothing, "30d": nothing },
    earned24hParts: [],
    historyComplete: false,
    pnl: null,
    // GIFT has no price; the debt is not taken off the dollars.
    byKind: [
      { kind: "coins", valueUsd: "900", share: "0.9", stale: true },
      { kind: "idle", valueUsd: "250", share: "0.25", stale: false },
      { kind: "debts", valueUsd: "-150", share: "-0.15", stale: true },
    ],
    byAsset: [
      { asset: "SOL", valueUsd: "900", share: "0.9", stale: true },
      { asset: "USDT", valueUsd: "100", share: "0.1", stale: true },
    ],
    otherAssets: null,
    byAccount: [
      {
        account: { id: "bybit", name: "Bybit" },
        loan: false,
        valueUsd: "900",
        share: "0.9",
        stale: true,
      },
      {
        account: { id: "bybit", name: "Bybit" },
        loan: true,
        valueUsd: "-150",
        share: "-0.15",
        stale: true,
      },
      {
        account: { id: "cash", name: "Cash" },
        loan: false,
        valueUsd: "250",
        share: "0.25",
        stale: false,
      },
    ],
    unpriced: ["GIFT"],
  });
});

it("up to a month the line has every snapshot, then the last one of each day", async () => {
  await taken(
    [100 * DAY, "1"],
    [45 * DAY + HOUR, "2"],
    [45 * DAY, "3"],
    // 00:05 and 23:05 of one day, after two days without any.
    [42 * DAY + 12 * HOUR, "4"],
    [41 * DAY + 13 * HOUR, "5"],
    [7 * DAY + HOUR, "6"],
    [7 * DAY, "7"],
    [HOUR, "8"],
    [0, "9"],
  );
  expect(await line("1W")).toEqual([
    ["2026-12-09T12:05", "7"],
    ["2026-12-16T11:05", "8"],
    ["2026-12-16T12:05", "9"],
  ]);
  expect((await line("1M")).map(([, usd]) => usd)).toEqual(["6", "7", "8", "9"]);
  const quarter = [
    ["2026-11-01T12:05", "3"],
    ["2026-11-04T23:05", "5"],
    ["2026-12-09T12:05", "7"],
    ["2026-12-16T12:05", "9"],
  ];
  expect(await line("3M")).toEqual(quarter);
  expect(await line("All")).toEqual([["2026-09-07T12:05", "1"], ...quarter]);
});

it("of two syncs that overlapped the later snapshot is the latest, whichever was stored first", async () => {
  await taken([0, "20"], [3000, "10"]);
  expect((await summary())?.totalUsd).toBe("20");
  expect((await line("1W")).at(-1)).toEqual(["2026-12-16T12:05", "20"]);
});

it("a point says that a part of it is carried over", async () => {
  await taken([HOUR, "5"], [0, "5", "partial"]);
  const { points } = PortfolioHistory.parse(
    await (await ask("portfolio/history?period=1W")).json(),
  );
  expect(points.map(({ status }) => status)).toEqual(["ok", "partial"]);
});

it("refuses a period there is none of", async () => {
  const response = await ask("portfolio/history?period=2W");
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "Wrong in the address: period" });
});
