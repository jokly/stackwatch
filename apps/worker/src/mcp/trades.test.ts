import { env } from "cloudflare:workers";
import { Trades } from "@stackwatch/contract/trades";
import { decimal } from "@stackwatch/core/common/decimal";
import { drizzle } from "drizzle-orm/d1";
import { expect, it } from "vitest";
import { loaded } from "../../test/rows.ts";
import { api } from "../../test/api.ts";
import { askTool, callTool } from "../../test/mcp.ts";
import { trades } from "../db/schema.ts";

type Row = { at: string } & Partial<Omit<typeof trades.$inferInsert, "at">>;
async function add(...rows: Row[]) {
  await loaded();
  const db = drizzle(env.DB);
  const [first, ...others] = rows.map(({ at, ...row }) =>
    db.insert(trades).values({
      accountId: "bybit",
      source: "bybit",
      asset: "SOL",
      side: "buy",
      qty: decimal("1"),
      priceUsd: decimal("100"),
      quoteAsset: "USDT",
      feeQty: decimal("0.1"),
      feeAsset: "USDT",
      feeUsd: decimal("0.1"),
      ...row,
      at: Date.parse(at),
    }),
  );
  if (first) await db.batch([first, ...others]);
}

const over = async (from: string, to: string) =>
  (await askTool("list_trades", { from, to })).trades;
const times = (answer: { trades: { at: string }[] }) =>
  answer.trades.map(({ at }) => at.slice(0, 16));

it("the trades are the orders of the dashboard", async () => {
  await add(
    { at: "2026-12-01T10:00Z", orderId: "a" },
    { at: "2026-12-01T10:01Z", orderId: "a", priceUsd: decimal("130"), feeAsset: "MNT" },
    { at: "2026-12-02T10:00Z", asset: "BTC", side: "sell", source: "manual" },
  );
  const list = await askTool("list_trades");
  expect(list).toMatchObject({
    // Bybit was never synced here.
    historyComplete: false,
    trades: [
      { at: "2026-12-02T10:00:00.000Z", asset: "BTC", side: "sell", source: "manual" },
      {
        at: "2026-12-01T10:01:00.000Z",
        asset: "SOL",
        qty: "2",
        priceUsd: "115",
        feeQty: null,
        feeAsset: null,
        feeUsd: "0.2",
        executions: 2,
      },
    ],
    next: null,
  });
  await loaded({ trades: Date.now() });
  expect((await askTool("list_trades")).historyComplete).toBe(true);

  const shown = Trades.parse(await (await api("GET", "trades")).json()).trades;
  expect(list.trades).toEqual(
    shown.map(({ id: _id, at, ...trade }) => ({ at: new Date(at).toISOString(), ...trade })),
  );
});

it("an order over the edge of a period is whole, in the period of its last execution", async () => {
  await add(
    { at: "2026-12-01T23:59Z", orderId: "a" },
    { at: "2026-12-02T00:01Z", orderId: "a" },
    { at: "2026-12-03T23:59Z", orderId: "b" },
    { at: "2026-12-04T00:01Z", orderId: "b" },
  );
  expect(await over("2026-12-01", "2026-12-01")).toEqual([]);
  expect(await over("2026-12-02", "2026-12-03")).toMatchObject([
    { at: "2026-12-02T00:01:00.000Z", qty: "2", executions: 2 },
  ]);
  expect(await over("2026-12-04", "2026-12-04")).toMatchObject([
    { at: "2026-12-04T00:01:00.000Z", qty: "2", executions: 2 },
  ]);
  expect(await callTool("list_trades", { from: "2026-12-04", to: "2026-12-01" })).toEqual({
    isError: true,
    text: "The period has to start before it ends",
  });
});

it("gives the trades of a coin and a period in parts, each once", async () => {
  const hours = Array.from({ length: 5 }, (_, i) => `2026-12-02T0${i}:00Z`);
  await add(
    { at: "2026-12-01T12:00Z" },
    ...hours.map((at) => ({ at })),
    { at: "2026-12-02T02:30Z", asset: "BTC" },
    { at: "2026-12-03T12:00Z" },
  );
  const asked = { asset: "sol", from: "2026-12-02", to: "2026-12-02", limit: 3 };

  const first = await askTool("list_trades", asked);
  expect(times(first)).toEqual(["2026-12-02T04:00", "2026-12-02T03:00", "2026-12-02T02:00"]);
  const last = await askTool("list_trades", { ...asked, before: first.next });
  expect(times(last)).toEqual(["2026-12-02T01:00", "2026-12-02T00:00"]);
  expect(last.next).toBeNull();
});
