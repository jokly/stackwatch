import { env, exports } from "cloudflare:workers";
import { Costs, Trades } from "@stackwatch/contract/trades";
import { decimal } from "@stackwatch/core/common/decimal";
import { drizzle } from "drizzle-orm/d1";
import { expect, it } from "vitest";
import { loaded } from "../../test/rows.ts";
import { trades } from "../db/schema.ts";

const get = (path: string) => exports.default.fetch(`https://stackwatch.test/api/${path}`);
/** The IDs of a page and the address of the next one. */
async function page(path: string) {
  const { trades: shown, next } = Trades.parse(await (await get(path)).json());
  return { ids: shown.map(({ id }) => id), next };
}

type Row = { id: number; at: number } & Partial<
  Pick<typeof trades.$inferInsert, "asset" | "side" | "orderId" | "qty" | "priceUsd" | "feeUsd">
>;
async function add(...rows: Row[]) {
  await loaded();
  const db = drizzle(env.DB);
  const [first, ...rest] = rows.map((row) =>
    db.insert(trades).values({
      accountId: "bybit",
      source: "bybit",
      asset: "BTC",
      side: "buy",
      qty: decimal("0.0184"),
      priceUsd: decimal("103870"),
      quoteAsset: "USDT",
      feeQty: decimal("0"),
      feeAsset: "USDT",
      feeUsd: decimal("0"),
      ...row,
    }),
  );
  if (first) await db.batch([first, ...rest]);
}

it("filters by the coin and the side, and names the coins there are", async () => {
  await add(
    { id: 1, at: 10, asset: "SOL" },
    { id: 2, at: 20 },
    { id: 3, at: 30, side: "sell" },
    { id: 4, at: 40 },
  );
  expect((await page("trades")).ids).toEqual([4, 3, 2, 1]);
  expect((await page("trades?asset=BTC")).ids).toEqual([4, 3, 2]);
  expect((await page("trades?side=buy")).ids).toEqual([4, 2, 1]);
  expect(await page("trades?asset=BTC&side=sell")).toEqual({ ids: [3], next: null });
  expect(await (await get("trades/assets")).json()).toEqual({ assets: ["BTC", "SOL"] });
});

it("gives every trade once over the pages, also those of the same moment", async () => {
  // 201 to buy, three a moment, and one to sell among them.
  const rows = Array.from({ length: 201 }, (_, i) => ({ id: i + 1, at: Math.floor(i / 3) }));
  await add(...rows, { id: 202, at: 30, side: "sell" });

  const first = await page("trades?side=buy");
  expect(first.ids).toHaveLength(100);
  const second = await page(`trades?side=buy&before=${first.next}`);
  expect(second.ids).toHaveLength(100);
  // What comes in meanwhile does not move the pages.
  await add({ id: 203, at: 1000 });
  const last = await page(`trades?side=buy&before=${second.next}`);

  expect(last).toEqual({ ids: [1], next: null });
  expect([...first.ids, ...second.ids]).toEqual(Array.from({ length: 200 }, (_, i) => 201 - i));
});

it("gives an order whole on one page, with its last execution's place", async () => {
  await add(
    // Began before the next page's orders and ended after them.
    { id: 1, at: 400, orderId: "long" },
    ...Array.from({ length: 98 }, (_, i) => ({ id: i + 2, at: 1000 + i, orderId: `o${i}` })),
    // Two orders of one moment, executed in turns, on both sides of the page's end.
    { id: 101, at: 500, orderId: "a" },
    { id: 102, at: 500, orderId: "b" },
    { id: 103, at: 500, orderId: "a" },
    { id: 104, at: 500, orderId: "b" },
    { id: 105, at: 2000, orderId: "long" },
  );
  const first = Trades.parse(await (await get("trades")).json());
  expect(first.trades).toHaveLength(100);
  expect(first.trades[0]).toMatchObject({ id: 1, at: 2000, qty: "0.0368", executions: 2 });
  expect(first.trades[99]).toMatchObject({ id: 102, qty: "0.0368", executions: 2 });

  const last = Trades.parse(await (await get(`trades?before=${first.next}`)).json());
  expect(last.trades).toMatchObject([{ id: 101, qty: "0.0368", executions: 2 }]);
  expect(last.next).toBeNull();
});

const fees = async (query: string) => await (await get(`trades/fees?${query}`)).json();

it("lists and sums the fees of the orders of a period by their last execution", async () => {
  await add(
    // Began before the period and ended in it: in it whole.
    { id: 1, at: 90, orderId: "a", feeUsd: decimal("0.1") },
    { id: 2, at: 110, orderId: "a", feeUsd: decimal("0.2") },
    { id: 3, at: 150, side: "sell", feeUsd: decimal("1.05") },
    { id: 4, at: 150, asset: "SOL", feeUsd: decimal("7") },
    // At its end: of the next one.
    { id: 5, at: 200, feeUsd: decimal("100") },
  );

  expect((await page("trades?from=100&to=200")).ids).toEqual([4, 3, 1]);
  // Of every page, with the other filters.
  expect(await fees("from=100&to=200&asset=BTC")).toEqual({ feesUsd: "1.35" });
  expect(await fees("")).toEqual({ feesUsd: "108.35" });
  expect(await fees("side=reward")).toEqual({ feesUsd: "0" });
});

it("counts the average price by the executions, not by the orders of the list", async () => {
  const one = decimal("1");
  await add(
    { id: 1, at: 10, orderId: "buy", qty: one, priceUsd: decimal("100") },
    { id: 2, at: 20, orderId: "sell", side: "sell", qty: one, priceUsd: decimal("150") },
    { id: 3, at: 30, orderId: "buy", qty: one, priceUsd: decimal("200") },
  );
  const list = Trades.parse(await (await get("trades")).json()).trades;
  expect(list).toMatchObject([
    { side: "buy", qty: "2", priceUsd: "150" },
    { side: "sell", qty: "1", priceUsd: "150" },
  ]);
  // The one bought at 100 was sold at 150. By orders there would be no profit.
  const { assets } = Costs.parse(await (await get("costs")).json());
  expect(assets).toEqual([
    { asset: "BTC", qty: "1", averagePriceUsd: "200", realizedPnlUsd: "50" },
  ]);
});

it("exactly a page has nothing older", async () => {
  await add(...Array.from({ length: 100 }, (_, i) => ({ id: i + 1, at: i })));
  expect((await page("trades")).next).toBeNull();
});

it("says which part of the address is wrong", async () => {
  const response = await get("trades?side=hold");
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error: "Wrong in the address: side" });
  expect((await get("trades?before=yesterday")).status).toBe(400);
  expect((await get("trades/fees?from=yesterday")).status).toBe(400);
});
