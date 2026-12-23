import apiKey from "@stackwatch/worker/test/bybit/apiKey.json" with { type: "json" };
import wallets from "@stackwatch/worker/test/bybit/wallets.json" with { type: "json" };
import { expect, test } from "./stackwatch.ts";

test("a trade and a balance written down by hand are in the numbers", async ({
  page,
  sources,
  db,
}) => {
  sources["/v5/user/query-api"] = apiKey;
  sources["/v5/execution/list"] = { retCode: 0, result: { list: [] } };
  sources["/v5/account/wallet-balance"] = { retCode: 0, result: { list: [] } };
  sources["/v5/asset/transfer/query-account-coins-balance"] = wallets.funding;
  sources["/v5/market/tickers"] = wallets.tickers;
  await db.prepare("INSERT INTO coins (symbol, listed_at) VALUES ('SOL', 0)").run();

  await page.goto("/assets");
  await page.getByRole("link", { name: "Trades" }).click();
  await page.getByRole("button", { name: "Add trade" }).click();
  const trade = page.getByRole("dialog", { name: "Add a trade" });
  await trade.getByRole("textbox", { name: "Coin" }).fill("sol");
  await trade.getByLabel("Quantity").fill("25");
  await trade.getByLabel("Price").fill("79");
  await trade.getByLabel("Fee", { exact: true }).fill("25");
  await trade.getByLabel("Date").fill("2026-01-15T12:30");
  await trade.getByRole("button", { name: "Add trade" }).click();
  await expect(
    page.getByRole("rowheader", { name: /SOL.*Manual.*Jan 15, 2026, 12:30/ }),
  ).toBeVisible();

  await page.goto("/settings");
  await page.getByRole("button", { name: "Add balance" }).click();
  const balance = page.getByRole("dialog", { name: "Add a balance" });
  await balance.getByLabel("Place").fill("OKX");
  await balance.getByLabel("Coin").fill("SOL");
  await balance.getByLabel("Quantity").fill("5");
  await balance.getByRole("button", { name: "Add balance" }).click();
  await expect(page.getByRole("rowheader", { name: /SOL.*OKX/ })).toBeVisible();

  await page.getByRole("button", { name: "Change SOL in OKX" }).click();
  const change = page.getByRole("dialog", { name: "Change SOL in OKX" });
  await change.getByLabel("Place").fill("Kraken");
  await change.getByRole("button", { name: "Change" }).click();
  await expect(page.getByRole("rowheader", { name: /SOL.*Kraken/ })).toBeVisible();

  await page.getByRole("link", { name: "Assets" }).click();
  // 20 on Bybit and 5 on OKX at 105; the average is (25 × 79 + 25) / 25 = 80.
  const sol = page.getByRole("table", { name: "Assets" }).getByRole("row", { name: /SOL/ });
  await expect(sol).toContainText("$2,625.00");
  await expect(sol).toContainText("$80.00");
  await expect(sol).toContainText("+$625.00");
});

test("a reward written down by hand cost nothing: all it is worth is profit", async ({
  page,
  sources,
  db,
}) => {
  sources["/v5/user/query-api"] = apiKey;
  sources["/v5/execution/list"] = { retCode: 0, result: { list: [] } };
  sources["/v5/account/wallet-balance"] = { retCode: 0, result: { list: [] } };
  sources["/v5/asset/transfer/query-account-coins-balance"] = wallets.funding;
  sources["/v5/market/tickers"] = wallets.tickers;
  await db.prepare("INSERT INTO coins (symbol, listed_at) VALUES ('SOL', 0)").run();

  await page.goto("/assets/trades");
  await page.getByRole("button", { name: "Add trade" }).click();
  const trade = page.getByRole("dialog", { name: "Add a trade" });
  await trade.getByRole("radio", { name: "Reward" }).click();
  await trade.getByRole("textbox", { name: "Coin" }).fill("sol");
  await trade.getByLabel("Quantity").fill("20");
  await trade.getByLabel("Date").fill("2026-01-15T12:30");
  await trade.getByRole("button", { name: "Add trade" }).click();
  await expect(page.getByRole("row", { name: /SOL.*Manual.*Reward/ })).toBeVisible();

  await page.getByRole("link", { name: "Assets" }).click();
  await page.getByRole("button", { name: "Take the first snapshot" }).click();
  // 20 on Bybit at 105, of which nothing was paid.
  const sol = page.getByRole("table", { name: "Assets" }).getByRole("row", { name: /SOL/ });
  await expect(sol).toContainText("$0.00");
  await expect(sol).toContainText("+$2,100.00");
});
