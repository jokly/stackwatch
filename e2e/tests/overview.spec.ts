import { bybitLoaded, expect, test } from "./stackwatch.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

test("the overview shows the latest snapshot, a chart of the period in the address", async ({
  page,
  db,
}) => {
  const now = Date.now();
  const snapshot = db.prepare(
    "INSERT INTO snapshots (taken_at, total_usd, status, exchanges_read) VALUES (?, ?, 'ok', 1)",
  );
  const position = db.prepare(
    `INSERT INTO snapshot_positions (snapshot_id, account_id, asset, position_type, qty, price_usd, value_usd, stale)
     VALUES ((SELECT max(id) FROM snapshots), 'bybit', ?, ?, ?, ?, ?, 0)`,
  );
  await db.batch([
    ...bybitLoaded(db),
    snapshot.bind(now - 60 * DAY, "5000"),
    snapshot.bind(now - DAY, "7000"),
    position.bind("SOL", "wallet", "100", "100", "10000"),
    position.bind("USDT", "loan", "-3000", "1", "-3000"),
    // 1000 came in since: the total grew by 3000, and the coins by 2000.
    snapshot.bind(now, "10000"),
    position.bind("SOL", "wallet", "100", "120", "12000"),
    position.bind("USDT", "loan", "-2000", "1", "-2000"),
    db
      .prepare(
        `INSERT INTO trades (account_id, source, external_id, asset, side, qty, price_usd, quote_asset, fee_qty, fee_asset, fee_usd, ts)
         VALUES ('bybit', 'bybit', '1', 'SOL', 'buy', '100', '90', 'USDT', '0', 'USDT', '0', ?)`,
      )
      .bind(now - 30 * DAY),
  ]);

  await page.goto("/");
  await expect(page.getByText("Earned 24h", { exact: true }).locator("..")).toContainText(
    "+$2,000.00+28.57%",
  );
  await expect(page.getByRole("table", { name: "Earned 24h by asset" })).toContainText(
    "SOL+$2,000.00",
  );
  await expect(page.getByRole("list", { name: "Allocation by kind" })).toContainText(
    "Debts−$2,000.00−20.0%",
  );
  await expect(page.getByRole("list", { name: "Allocation by asset" })).toContainText("USDT, loan");
  await expect(page.getByRole("list", { name: "Allocation by place" })).toContainText(
    "Bybit, loan−$2,000.00−20.0%",
  );

  const chart = page.getByRole("slider", { name: "Portfolio value" });
  await expect(chart).toHaveAttribute("aria-valuemax", "1");
  await page.getByRole("radio", { name: "3M" }).click();
  await expect(chart).toHaveAttribute("aria-valuemax", "2");
  await expect(page).toHaveURL(/\/\?period=3M$/);

  await page.reload();
  await expect(chart).toHaveAttribute("aria-valuemax", "2");
  await expect(page.getByRole("radio", { name: "3M" })).toBeChecked();
});

test("the performance of the week against BTC and ETH, once the PnL is counted", async ({
  page,
  db,
}) => {
  const now = Date.now();
  const snapshot = db.prepare(
    "INSERT INTO snapshots (taken_at, total_usd, status, exchanges_read, btc_usd, eth_usd) VALUES (?, ?, 'ok', 1, ?, ?)",
  );
  const position = db.prepare(
    `INSERT INTO snapshot_positions (snapshot_id, account_id, asset, position_type, qty, price_usd, value_usd, stale)
     VALUES ((SELECT max(id) FROM snapshots), 'bybit', ?, 'wallet', ?, ?, ?, 0)`,
  );
  await db.batch([
    ...bybitLoaded(db, { trades: now }),
    db
      .prepare(
        `INSERT INTO trades (account_id, source, external_id, asset, side, qty, price_usd, quote_asset, fee_qty, fee_asset, fee_usd, ts)
         VALUES ('bybit', 'bybit', '1', 'SOL', 'buy', '10', '100', 'USDT', '0', 'USDT', '0', ?)`,
      )
      .bind(now - 30 * DAY),
    snapshot.bind(now - 2 * DAY, "4000", "80000", "2000"),
    position.bind("SOL", "10", "100", "1000"),
    position.bind("USDT", "3000", "1", "3000"),
    // $1000 came in, and the coins brought $200: of $5000 and of $1000.
    snapshot.bind(now, "5200", "84000", "1900"),
    position.bind("SOL", "10", "120", "1200"),
    position.bind("USDT", "4000", "1", "4000"),
  ]);
  await page.goto("/");
  await page.getByRole("radio", { name: "Performance" }).click();
  await expect(page.getByText("Still being counted").first()).toBeVisible();

  const counted = await page.request.post("/api/snapshots/count", {
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(counted.ok()).toBe(true);
  await page.reload();
  await expect(page.getByRole("slider", { name: "Performance" })).toHaveAttribute(
    "aria-valuetext",
    /: Portfolio \+4\.00%, Coins \+20\.00%, BTC \+5\.00%, ETH −5\.00%$/,
  );
  await expect(page).toHaveURL(/\/\?chart=performance$/);
});
