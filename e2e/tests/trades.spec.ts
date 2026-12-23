import apiKey from "@stackwatch/worker/test/bybit/apiKey.json" with { type: "json" };
import deposits from "@stackwatch/worker/test/bybit/deposits.json" with { type: "json" };
import wallets from "@stackwatch/worker/test/bybit/wallets.json" with { type: "json" };
import { bybitLoaded, expect, test } from "./stackwatch.ts";

test("trades are filtered through the address, which a reload keeps", async ({ page, db }) => {
  const add = db.prepare(
    `INSERT INTO trades (account_id, source, asset, side, qty, price_usd, quote_asset, fee_qty, fee_asset, fee_usd, ts)
     VALUES ('bybit', 'bybit', ?, ?, '0.5', '200', 'USDT', '0.1', 'USDT', '0.1', ?)`,
  );
  await db.batch([
    ...bybitLoaded(db),
    add.bind("BTC", "buy", 1_797_300_000_000),
    add.bind("BTC", "sell", 1_797_310_000_000),
    add.bind("SOL", "sell", 1_797_320_000_000),
  ]);
  const trades = page.getByRole("table", { name: "Trades" }).getByRole("rowheader");

  await page.goto("/assets/trades");
  await expect(trades).toHaveText([/SOL/, /BTC/, /BTC/]);

  await page.getByRole("combobox", { name: "Coin" }).click();
  await page.getByRole("option", { name: "BTC" }).click();
  await page.getByRole("radio", { name: "Sell" }).click();
  await expect(trades).toHaveText([/BTC/]);
  await expect(page).toHaveURL(/\/assets\/trades\?asset=BTC&side=sell$/);

  await page.reload();
  await expect(trades).toHaveText([/BTC/]);
  await expect(page.getByRole("radio", { name: "Sell" })).toBeChecked();

  // The trades are of Dec 15 in UTC, and of Dec 14 or 15 wherever the browser is.
  await page.getByRole("textbox", { name: "From" }).fill("2026-12-13");
  await expect(page).toHaveURL(/&from=2026-12-13$/);
  await expect(trades).toHaveText([/BTC/]);
  await expect(page.getByText("$0.10")).toBeVisible();
  await page.getByRole("textbox", { name: "To", exact: true }).fill("2026-12-13");
  await expect(page.getByText("No trades match the filters")).toBeVisible();
});

test("a deposit Bybit tells of is on the Trades tab, where Holdings leads for a coin that differs", async ({
  page,
  db,
  sources,
}) => {
  // The trades and the moves are loaded up to now: a sync asks for the last days only. The trades
  // of SOL are many, and less than what is held.
  const now = Date.now();
  const buy = db.prepare(
    `INSERT INTO trades (account_id, source, asset, side, qty, price_usd, quote_asset, fee_qty, fee_asset, fee_usd, ts)
     VALUES ('bybit', 'bybit', 'SOL', 'buy', '0.1', '100', 'USDT', '0', 'USDT', '0', ?)`,
  );
  await db.batch([
    ...bybitLoaded(db, { trades: now, moves: now }),
    ...Array.from({ length: 30 }, (_, i) => buy.bind(now - (i + 2) * 3_600_000)),
  ]);
  sources["/v5/user/query-api"] = apiKey;
  sources["/v5/execution/list"] = { retCode: 0, result: { list: [] } };
  sources["/v5/account/wallet-balance"] = wallets.unified;
  sources["/v5/asset/transfer/query-account-coins-balance"] = wallets.funding;
  sources["/v5/market/tickers"] = wallets.tickers;
  const [row] = deposits.result.rows;
  sources["/v5/asset/deposit/query-record"] = {
    ...deposits,
    result: {
      rows: [{ ...row, coin: "SOL", amount: "3.5", successAt: String(now - 3_600_000) }],
      nextPageCursor: "",
    },
  };

  await page.goto("/assets");
  await page.getByRole("button", { name: "Take the first snapshot" }).click();
  await page.getByRole("button", { name: "Deposits and withdrawals of SOL" }).click();

  await expect(page).toHaveURL(/\/assets\/trades\?asset=SOL#moves$/);
  const moves = page.getByRole("table", { name: "Deposits and withdrawals" });
  await expect(moves.getByRole("rowheader")).toHaveText([/SOL/]);
  await expect(moves.getByRole("row", { name: /SOL/ })).toContainText("+3.5");
  await expect(page.getByRole("heading", { name: "Deposits and withdrawals" })).toBeInViewport();
});
