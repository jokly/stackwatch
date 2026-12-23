import apiKey from "@stackwatch/worker/test/bybit/apiKey.json" with { type: "json" };
import earn from "@stackwatch/worker/test/bybit/earn.json" with { type: "json" };
import wallets from "@stackwatch/worker/test/bybit/wallets.json" with { type: "json" };
import { expect, test } from "./stackwatch.ts";

test("what is in Bybit Earn comes with the snapshot and is a deposit", async ({
  page,
  sources,
}) => {
  sources["/v5/user/query-api"] = apiKey;
  sources["/v5/execution/list"] = { retCode: 0, result: { list: [] } };
  sources["/v5/account/wallet-balance"] = { retCode: 0, result: { list: [] } };
  sources["/v5/asset/transfer/query-account-coins-balance"] = wallets.funding;
  sources["/v5/market/tickers"] = wallets.tickers;
  sources["/v5/earn/position?FlexibleSaving"] = earn.earn;

  await page.goto("/stables");
  await page.getByRole("button", { name: "Take the first snapshot" }).click();
  // 300 in Funding lies idle; the SOL in Earn is not a dollar.
  await expect(page.getByText("$2,300.50")).toBeVisible();
  const deposits = page.getByRole("table", { name: "Deposits" });
  await expect(deposits.getByRole("rowheader")).toHaveText([/Flexible Savings.*USDT/]);
  await expect(deposits.getByRole("row", { name: /Flexible/ })).toContainText("$2,000.50");
});

test("a transfer written down is not income, until it is deleted", async ({ page, db }) => {
  await db.batch([
    db.prepare(
      "INSERT INTO accounts (id, type, name, created_at) VALUES ('0x1', 'evm_wallet', 'Main', 0)",
    ),
    db
      .prepare(
        "INSERT INTO snapshots (id, taken_at, total_usd, status) VALUES (1, ?, '1000', 'ok')",
      )
      .bind(Date.UTC(2026, 0, 1)),
    db
      .prepare(
        "INSERT INTO snapshots (id, taken_at, total_usd, status) VALUES (2, ?, '1501', 'ok')",
      )
      .bind(Date.UTC(2026, 0, 11)),
    ...[
      [1, "1000"],
      [2, "1501"],
    ].map(([id, qty]) =>
      db
        .prepare(
          `INSERT INTO snapshot_positions (snapshot_id, account_id, asset, position_type, qty, price_usd, value_usd, stale, protocol)
           VALUES (?, '0x1', 'USDC', 'deposit', ?, '1', ?, 0, 'Aave')`,
        )
        .bind(id, qty, qty),
    ),
  ]);

  await page.goto("/stables?period=All");
  const deposit = page.getByRole("table", { name: "Deposits" }).getByRole("row", { name: /Aave/ });
  await expect(deposit).toContainText("+$501.00");

  await page.getByRole("button", { name: "Add transfer" }).click();
  const form = page.getByRole("dialog", { name: "Add a transfer" });
  await form.getByLabel("Amount").fill("500");
  await form.getByLabel("Date").fill("2026-01-05T12:30");
  await form.getByRole("button", { name: "Add transfer" }).click();
  await expect(deposit).toContainText("+$1.00");

  await page.getByRole("button", { name: /^Delete Put in 500 USDC/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(deposit).toContainText("+$501.00");
});
