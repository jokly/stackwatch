import { env, exports } from "cloudflare:workers";
import { Assets } from "@stackwatch/contract/assets";
import { Costs, Trades } from "@stackwatch/contract/trades";
import { decimal } from "@stackwatch/core/common/decimal";
import { drizzle } from "drizzle-orm/d1";
import { beforeEach, expect, it } from "vitest";
import { api } from "../../test/api.ts";
import { loaded, taken } from "../../test/rows.ts";
import { accounts, coins, payouts, snapshots, trades } from "../db/schema.ts";

const DAY = 24 * 3_600_000;
const BOUGHT = Date.UTC(2026, 11, 10);
const db = () => drizzle(env.DB);

const ENTRY = {
  asset: "ETH",
  side: "buy",
  qty: "1",
  priceUsd: "96",
  fee: "4",
  feeIn: "usd",
  at: BOUGHT - DAY,
};
const add = (change: object = {}) => api("POST", "trades", { ...ENTRY, ...change });
const list = async () => Trades.parse(await (await api("GET", "trades")).json()).trades;
const costs = async () => Costs.parse(await (await api("GET", "costs")).json()).assets;

/** On Bybit: 1 ETH bought at 200, then half of it sold at 300. */
beforeEach(async () => {
  await loaded();
  await db().insert(coins).values({ symbol: "ETH", listedAt: BOUGHT });
  const trade = {
    accountId: "bybit",
    source: "bybit" as const,
    asset: "ETH",
    quoteAsset: "USDT" as const,
    feeQty: decimal("0"),
    feeAsset: "USDT",
    feeUsd: decimal("0"),
  };
  await db()
    .insert(trades)
    .values([
      { ...trade, side: "buy", qty: decimal("1"), priceUsd: decimal("200"), at: BOUGHT },
      { ...trade, side: "sell", qty: decimal("0.5"), priceUsd: decimal("300"), at: BOUGHT + DAY },
    ]);
});

const BYBIT_ALONE = { asset: "ETH", qty: "0.5", averagePriceUsd: "200", realizedPnlUsd: "50" };
const REWARD = { asset: "ETH", side: "reward", qty: "1", at: BOUGHT - DAY };
/** Interest of Bybit Earn, in the coin it is paid in. */
const earned = (asset: string, qty: string, at: number) => ({
  accountId: "bybit-earn",
  protocol: "Flexible Savings",
  externalId: `${asset} ${at}`,
  asset,
  qty: decimal(qty),
  principal: decimal("100"),
  at,
});

it("a manual trade counts by its time, not by when it was written down, and not after it is deleted", async () => {
  expect(await costs()).toEqual([BYBIT_ALONE]);

  expect((await add()).status).toBe(204);
  // (96 + 4 + 200) / 2 = 150 before the sale: 0.5 × (300 − 150) = 75. After it would be 50.
  expect(await costs()).toEqual([
    { asset: "ETH", qty: "1.5", averagePriceUsd: "150", realizedPnlUsd: "75" },
  ]);
  const [, , manual] = await list();
  expect(manual).toMatchObject({ source: "manual", at: BOUGHT - DAY, feeUsd: "4" });

  expect((await api("DELETE", `trades/${manual?.id}`)).status).toBe(204);
  expect(await costs()).toEqual([BYBIT_ALONE]);
});

it("a reward is bought at zero, by its time; so is Earn's interest in a coin, not in a dollar", async () => {
  expect((await api("POST", "trades", REWARD)).status).toBe(204);
  // (0 + 200) / 2 = 100 before the sale: 0.5 × (300 − 100) = 100.
  expect(await costs()).toEqual([
    { asset: "ETH", qty: "1.5", averagePriceUsd: "100", realizedPnlUsd: "100" },
  ]);
  const [, , reward] = await list();
  expect(reward).toMatchObject({ source: "manual", side: "reward", priceUsd: "0", feeUsd: "0" });

  await db()
    .insert(payouts)
    .values([earned("ETH", "0.5", BOUGHT + 2 * DAY), earned("USDT", "3", BOUGHT + 2 * DAY)]);
  // 1.5 × 100 / 2 = 75; the dollar's interest is the income of its deposit, not a coin bought.
  expect(await costs()).toEqual([
    { asset: "ETH", qty: "2", averagePriceUsd: "75", realizedPnlUsd: "100" },
  ]);
  // Not in the list: it is the interest of Earn, one a day.
  expect(await list()).toHaveLength(3);
});

it("a reward is of a coin held or traded on Bybit's spot: all it is worth is profit, and it can be sold", async () => {
  await db()
    .insert(accounts)
    .values({ id: "evm:0x1", type: "evm_wallet", name: "Main", createdAt: 1 });
  await taken(BOUGHT, [
    ["evm:0x1", "AVOX", "100", "5"],
    ["evm:0x1", "cbBTC", "0.01", "1000"],
  ]);
  for (const asset of ["NOPE", "USDT"])
    expect(await (await api("POST", "trades", { ...REWARD, asset })).json()).toMatchObject({
      fields: {
        asset:
          asset === "NOPE"
            ? "There is no NOPE on Bybit's spot or in the portfolio: check the name"
            : "USDT is a dollar, it has no average price",
      },
    });

  expect((await api("POST", "trades", { ...REWARD, asset: "AVOX", qty: "100" })).status).toBe(204);
  const { assets } = Assets.parse(await (await api("GET", "assets")).json());
  expect(assets.find(({ asset }) => asset === "AVOX")).toMatchObject({
    averagePriceUsd: "0",
    unrealizedPnl: { usd: "5", ratio: null },
    tradesQty: null,
  });
  // The name as the snapshot has it, not in capitals.
  expect((await api("POST", "trades", { ...REWARD, asset: "cbbtc", qty: "0.01" })).status).toBe(
    204,
  );
  expect((await list()).map(({ asset }) => asset)).toContain("cbBTC");
  const cbbtc = {
    ...ENTRY,
    asset: "cbBTC",
    side: "sell",
    qty: "0.01",
    priceUsd: "90000",
    fee: "0",
  };
  expect((await add(cbbtc)).status).toBe(204);
  // Off Bybit's spot, it can still be sold, as it is owned.
  const sold = { ...ENTRY, asset: "AVOX", side: "sell", qty: "50", priceUsd: "0.06", fee: "0" };
  expect((await add(sold)).status).toBe(204);
});

it("what is sold above what was bought is in no PnL", async () => {
  await add({ side: "sell", qty: "2", priceUsd: "260", fee: "4", at: BOUGHT + 2 * DAY });
  // Half a coin is left of the 2: 50 + 0.5 × (260 − 200) − 4 × 0.5 / 2 = 79.
  expect(await costs()).toEqual([
    { asset: "ETH", qty: "0", averagePriceUsd: "200", realizedPnlUsd: "79" },
  ]);
});

it("a trade does not change a balance: no snapshot comes of it", async () => {
  await add();
  expect(await db().select().from(snapshots)).toEqual([]);
});

it("a trade of Bybit cannot be deleted", async () => {
  const [ofBybit] = await list();
  const response = await api("DELETE", `trades/${ofBybit?.id}`);
  expect(response.status).toBe(422);
  expect(await response.json()).toEqual({
    error: "This trade came from an exchange: it cannot be deleted",
    fields: {},
  });
  expect((await api("DELETE", "trades/99")).status).toBe(404);
  expect(await list()).toHaveLength(2);
});

it("says what is wrong with each value, for the fields of the form", async () => {
  const response = await add({ asset: "nope", qty: "0" });
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({
    fields: {
      asset: "Bybit does not trade NOPE for USDT, so it has no price here",
      qty: "Enter a quantity above zero",
    },
  });
  expect((await add({ asset: " eth " })).status).toBe(204);
  expect((await list()).map(({ asset }) => asset)).toEqual(["ETH", "ETH", "ETH"]);
});

it.each([
  ["an exponent", { qty: "1e999999" }, "Wrong in the request: qty"],
  ["a comma", { priceUsd: "1,234.5" }, "Wrong in the request: priceUsd"],
  ["a minus", { fee: "-4" }, "Wrong in the request: fee"],
])("does not take %s for a number", async (_, change, error) => {
  const response = await add(change);
  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error });
});

it("a coin Bybit has dropped can be sold if it was bought, and not bought", async () => {
  await db().delete(coins);
  await db().insert(coins).values({ symbol: "SOL", listedAt: BOUGHT });
  const sell = { side: "sell", qty: "0.5", priceUsd: "0.000000001", fee: "0" };
  expect((await add(sell)).status).toBe(204);
  expect((await add()).status).toBe(422);
  expect((await add({ ...sell, asset: "GIFT" })).status).toBe(422);
});

it("before the first sync says where the list of coins comes from, of a reward too", async () => {
  await db().delete(coins);
  for (const entry of [ENTRY, REWARD])
    expect(await (await api("POST", "trades", entry)).json()).toMatchObject({
      fields: { asset: "The list of coins has not come from Bybit yet: take a snapshot first" },
    });
});

const EVIL = "https://evil.test";
it.each([
  // A plain form or `fetch` with "no-cors": the browser sends it without asking.
  ["a form", "POST", "trades", { "Content-Type": "text/plain", Origin: EVIL }],
  ["a form of the same company", "POST", "trades", { "Sec-Fetch-Site": "same-site", Origin: EVIL }],
  ["a request without a body", "POST", "sync", { Origin: EVIL }],
  ["no origin", "POST", "sync", {}],
  ["a deletion", "DELETE", "trades/1", { Origin: EVIL }],
])("takes nothing from another site: %s", async (_, method, path, headers) => {
  const body = path === "trades" ? JSON.stringify(ENTRY) : null;
  const request = new Request(`https://stackwatch.test/api/${path}`, { method, headers, body });
  expect((await exports.default.fetch(request)).status).toBe(403);
  expect(await list()).toHaveLength(2);
});

it("does not let another site ask to send JSON or a deletion", async () => {
  const response = await exports.default.fetch("https://stackwatch.test/api/trades", {
    method: "OPTIONS",
    headers: {
      Origin: EVIL,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    },
  });
  expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
});
