import apiKey from "@stackwatch/worker/test/bybit/apiKey.json" with { type: "json" };
import coinInfo from "@stackwatch/worker/test/bybit/coinInfo.json" with { type: "json" };
import wallets from "@stackwatch/worker/test/bybit/wallets.json" with { type: "json" };
import prices from "@stackwatch/worker/test/defillama/prices.json" with { type: "json" };
import { bybitLoaded, expect, test } from "./stackwatch.ts";

test("the first snapshot is taken from the screen and shows what is on Bybit", async ({
  page,
  sources,
}) => {
  sources["/v5/user/query-api"] = apiKey;
  sources["/v5/execution/list"] = { retCode: 0, result: { list: [] } };
  sources["/v5/account/wallet-balance"] = wallets.unified;
  sources["/v5/asset/transfer/query-account-coins-balance"] = wallets.funding;
  sources["/v5/market/tickers"] = wallets.tickers;

  await page.goto("/assets");
  await page.getByRole("button", { name: "Take the first snapshot" }).click();

  const table = page.getByRole("table", { name: "Assets" });
  await expect(table.getByRole("rowheader")).toHaveText([
    /ETH/,
    /SOL/,
    /USDT/,
    /USDC.*Loan/,
    /GIFT/,
  ]);
  await expect(table.getByRole("row", { name: /ETH/ })).toContainText("$8,000.00");
  await expect(page.getByRole("status").getByText("Snapshot")).toBeVisible();

  // The card of a coin, also opened by its address, and back.
  await table.getByRole("link", { name: "ETH" }).click();
  await expect(page).toHaveURL(/\/assets\/coin\/ETH$/);
  await page.reload();
  const places = page.getByRole("table", { name: "Where it is" });
  await expect(places.getByRole("row", { name: /Bybit/ })).toContainText("$8,000.00");
  await page.getByRole("main").getByRole("link", { name: "Assets" }).click();
  await expect(table).toBeVisible();
});

test("a coin off Bybit's spot is in the total at the price of its contract", async ({
  page,
  sources,
  db,
}) => {
  // The trades are loaded: Bybit is not asked of contracts with the first load of them.
  await db.batch(bybitLoaded(db, { trades: Date.now() }));
  const bogus = "ethereum:0xB0B0b0b0B0B0b0b0B0B0b0b0B0B0b0b0B0B0b0b0";
  const balance = [
    { coin: "BOGUS", walletBalance: "20000" },
    { coin: "USDT", walletBalance: "10" },
  ];
  sources["/v5/user/query-api"] = apiKey;
  sources["/v5/execution/list"] = { retCode: 0, result: { list: [] } };
  sources["/v5/account/wallet-balance"] = { retCode: 0, result: { list: [] } };
  sources["/v5/asset/transfer/query-account-coins-balance"] = { retCode: 0, result: { balance } };
  sources["/v5/market/tickers"] = { retCode: 0, result: { list: [] } };
  sources["/v5/asset/coin/query-info"] = coinInfo.BOGUS;
  // Of now: a price a month old would be none.
  const told = { ...prices.coins[bogus], timestamp: Math.floor(Date.now() / 1000) };
  sources[`/prices/current/${bogus}`] = { coins: { [bogus]: told } };

  await page.goto("/assets");
  await page.getByRole("button", { name: "Take the first snapshot" }).click();

  // 20000 × 0.0001: more than the crumbs that are put away.
  const table = page.getByRole("table", { name: "Assets" });
  await expect(table.getByRole("row", { name: /BOGUS/ })).toContainText("$2.00");
});
