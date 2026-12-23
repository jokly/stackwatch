import { env } from "cloudflare:workers";
import { Assets } from "@stackwatch/contract/assets";
import { Portfolio } from "@stackwatch/contract/portfolio";
import { Costs } from "@stackwatch/contract/trades";
import { decimal } from "@stackwatch/core/common/decimal";
import { drizzle } from "drizzle-orm/d1";
import { expect, it } from "vitest";
import { loaded } from "../../test/rows.ts";
import { api } from "../../test/api.ts";
import { askTool } from "../../test/mcp.ts";
import { snapshotPositions, snapshots, trades } from "../db/schema.ts";

const DAY = 24 * 3_600_000;

const db = () => drizzle(env.DB);
const trade = (
  daysAgo: number,
  side: "buy" | "sell",
  asset: string,
  qty: string,
  price: string,
) => ({
  accountId: "bybit",
  source: "bybit" as const,
  asset,
  side,
  qty: decimal(qty),
  priceUsd: decimal(price),
  quoteAsset: "USDT" as const,
  feeQty: decimal("0"),
  feeAsset: "USDT",
  feeUsd: decimal("0"),
  at: Date.now() - daysAgo * DAY,
});

const day = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString();

/** Of 4 SOL bought at 100 two are sold, 60 and 10 days ago; the one ETH there was is sold. */
async function traded() {
  await loaded({ trades: Date.now() });
  await db()
    .insert(trades)
    .values(trade(90, "buy", "SOL", "4", "100"));
  await db()
    .insert(trades)
    .values(trade(80, "buy", "ETH", "1", "2000"));
  await db()
    .insert(trades)
    .values(trade(60, "sell", "SOL", "1", "130"));
  await db()
    .insert(trades)
    .values(trade(10, "sell", "SOL", "1", "90"));
  await db()
    .insert(trades)
    .values(trade(5, "sell", "ETH", "1", "2500"));
  const takenAt = Date.now() - 60_000;
  await db()
    .insert(snapshots)
    .values({ id: 1, takenAt, totalUsd: decimal("300"), status: "ok", exchangesRead: true });
  await db()
    .insert(snapshotPositions)
    .values({
      snapshotId: 1,
      accountId: "bybit",
      asset: "SOL",
      type: "wallet",
      qty: decimal("2"),
      priceUsd: decimal("150"),
      valueUsd: decimal("300"),
      stale: false,
    });
}

it("the PnL of the last 30 days, of all the time and of what is held", async () => {
  await traded();
  const { historyComplete, coins } = await askTool("get_pnl");
  expect(historyComplete).toBe(true);
  expect(coins).toEqual([
    {
      asset: "SOL",
      qty: "2",
      priceUsd: "150",
      averagePriceUsd: "100",
      // 2 × (150 − 100) of 200.
      unrealizedPnl: { usd: "100", ratio: "0.5" },
      // 90 − 100; with 130 − 100 before.
      realizedInPeriodUsd: "-10",
      realizedAllTimeUsd: "20",
      tradesQty: null,
      stale: false,
    },
    {
      asset: "ETH",
      qty: "0",
      priceUsd: null,
      averagePriceUsd: "2000",
      unrealizedPnl: null,
      realizedInPeriodUsd: "500",
      realizedAllTimeUsd: "500",
      tradesQty: null,
      stale: false,
    },
  ]);

  const shown = Assets.parse(await (await api("GET", "assets")).json()).assets[0];
  expect(coins[0]).toMatchObject({
    averagePriceUsd: shown?.averagePriceUsd,
    unrealizedPnl: shown?.unrealizedPnl,
  });
  const costs = Costs.parse(await (await api("GET", "costs")).json()).assets;
  expect(coins.map((coin: { realizedAllTimeUsd: string }) => coin.realizedAllTimeUsd)).toEqual(
    costs.map(({ realizedPnlUsd }) => realizedPnlUsd),
  );
});

it("the PnL of the whole portfolio is the sum of the coins, the same on the dashboard", async () => {
  await traded();
  // SOL: 20 realized and 100 unrealized; ETH, sold out: 500.
  const pnl = { totalUsd: "620", realizedUsd: "520", unrealizedUsd: "100" };
  const whole = { historyComplete: true, pnl: { ...pnl, unpriced: [], differing: [] } };
  const { portfolio } = await askTool("get_portfolio_summary");
  expect(portfolio).toMatchObject(whole);
  const shown = Portfolio.parse(await (await api("GET", "portfolio")).json()).portfolio;
  expect(shown).toMatchObject(whole);
  // The dashboard's alone: the 2 SOL held at their average of 100.
  expect(shown?.pnl?.investedUsd).toBe("200");
});

it("the PnL of the portfolio is null without a price, and names what the assets warn of", async () => {
  await traded();
  await db().update(snapshotPositions).set({ priceUsd: null, valueUsd: null });
  // Bought again and withdrawn.
  await db()
    .insert(trades)
    .values(trade(3, "buy", "ETH", "3", "2000"));
  const pnl = {
    totalUsd: null,
    realizedUsd: "520",
    unrealizedUsd: null,
    unpriced: ["SOL"],
    differing: ["ETH"],
  };
  expect((await askTool("get_portfolio_summary")).portfolio.pnl).toEqual(pnl);
  const shown = Portfolio.parse(await (await api("GET", "portfolio")).json()).portfolio;
  expect(shown?.pnl).toEqual({ ...pnl, investedUsd: null });
  const { assets } = Assets.parse(await (await api("GET", "assets")).json());
  expect(assets.filter(({ tradesQty }) => tradesQty !== null)).toMatchObject([{ asset: "ETH" }]);
});

it("one coin, over the period asked for", async () => {
  await traded();
  const { coins } = await askTool("get_pnl", { asset: "sol", from: day(70), to: day(30) });
  expect(coins).toMatchObject([
    { asset: "SOL", averagePriceUsd: "100", realizedInPeriodUsd: "30", realizedAllTimeUsd: "20" },
  ]);
  expect((await askTool("get_pnl", { asset: "DOGE" })).coins).toEqual([]);
});

it("says that the trade history is not whole, and knows no quantity before a snapshot", async () => {
  await loaded();
  await db()
    .insert(trades)
    .values(trade(5, "buy", "SOL", "1", "100"));
  expect(await askTool("get_pnl")).toMatchObject({
    historyComplete: false,
    takenAt: null,
    coins: [{ asset: "SOL", qty: null, unrealizedPnl: null }],
  });
});
