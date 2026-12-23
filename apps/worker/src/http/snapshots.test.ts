import { env } from "cloudflare:workers";
import { PortfolioSums } from "@stackwatch/contract/portfolio";
import { Counted } from "@stackwatch/contract/snapshots";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../../test/api.ts";
import { loaded, paid, taken, traded } from "../../test/rows.ts";
import { accounts, payouts, trades } from "../db/schema.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16, 12, 5);
const db = () => drizzle(env.DB);

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  await db()
    .insert(accounts)
    .values({ id: "evm:0x1", type: "evm_wallet", name: "Main", createdAt: 1 });
});
afterEach(() => {
  vi.useRealTimers();
});

const count = async () => Counted.parse(await (await api("POST", "snapshots/count")).json());
const sums = async () =>
  PortfolioSums.parse(await (await api("GET", "portfolio/sums?period=1W")).json()).points;
const totals = async () => (await sums()).map(({ pnl }) => pnl?.totalUsd ?? pnl);

/** 1 ETH bought at 100; two days ago it was worth 120, a day ago 150. */
async function portfolio() {
  await traded(NOW - 3 * DAY, "buy", "1", "100");
  await taken(NOW - 2 * DAY, [
    ["bybit", "ETH", "1", "120"],
    ["bybit", "USDT", "100", "100"],
    ["evm:0x1", "USDC", "100", "100", "Aave"],
  ]);
  await taken(NOW - DAY, [
    ["bybit", "ETH", "1", "150"],
    ["bybit", "USDT", "100", "100"],
  ]);
}

it("counts the PnL and the share of each kind of every snapshot", async () => {
  await portfolio();
  await loaded({ trades: NOW });
  expect((await sums()).map(({ pnl, kinds }) => [pnl, kinds])).toEqual([
    [null, null],
    [null, null],
  ]);

  expect(await count()).toEqual({ more: false });
  expect(await sums()).toEqual([
    {
      takenAt: NOW - 2 * DAY,
      status: "ok",
      // 1 × (120 − 100).
      pnl: { totalUsd: "20", realizedUsd: "0", unrealizedUsd: "20" },
      // 120, 100 and 100 of 320.
      kinds: { coins: "0.375", idle: "0.3125", deposits: "0.3125", debts: "0" },
    },
    {
      takenAt: NOW - DAY,
      status: "ok",
      pnl: { totalUsd: "50", realizedUsd: "0", unrealizedUsd: "50" },
      kinds: { coins: "0.6", idle: "0.4", deposits: "0", debts: "0" },
    },
  ]);
});

it("counts the PnL again from the time of a trade of the past that comes, or goes", async () => {
  await portfolio();
  await loaded({ trades: NOW });
  await count();

  // Found later: half of it sold at 200 between the two.
  await traded(NOW - 1.5 * DAY, "sell", "0.5", "200");
  expect(await totals()).toEqual(["20", null]);
  expect((await sums())[1]?.kinds?.coins).toBe("0.6");
  await count();
  // 0.5 × (200 − 100) sold, and 1 × (150 − 100) of what Bybit holds, more than the trades.
  expect(await totals()).toEqual(["20", "100"]);

  // The sale was half a day after the second one: what is without it now is counted again too.
  await db()
    .update(trades)
    .set({ at: NOW - 0.5 * DAY })
    .where(eq(trades.side, "sell"));
  expect(await totals()).toEqual(["20", null]);
  await count();

  await db().delete(trades);
  expect(await totals()).toEqual([null, null]);
  await count();
  // Interest paid in a coin is a reward of its day.
  await db().insert(payouts).values(paid("2026-12-15", "1"));
  expect((await sums()).map(({ pnl }) => pnl !== null)).toEqual([true, false]);
});

it("leaves the PnL the trades are not loaded up to, not the kinds, and counts a part a call", async () => {
  await portfolio();
  await loaded({ trades: NOW - 1.5 * DAY });
  await count();
  expect(await totals()).toEqual(["20", null]);
  expect((await sums())[1]?.kinds?.coins).toBe("0.6");

  for (let hour = 1; hour <= 24; hour++) await taken(NOW - DAY + hour * 60_000, []);
  await loaded({ trades: NOW });
  expect(await count()).toEqual({ more: true });
  expect(await count()).toEqual({ more: false });
  expect(await count()).toEqual({ more: false });
});
