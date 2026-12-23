import { bybitLoaded, expect, test } from "./stackwatch.ts";

// 7 hours ahead of UTC: the day of the person ends at 17:00 there.
test.use({ timezoneId: "Asia/Jakarta" });

test("what is on the accounts is written down twice, and the rest is counted", async ({
  page,
  db,
}) => {
  const snapshot = (id: number, takenAt: number, usd: string) => [
    db
      .prepare(
        "INSERT INTO snapshots (id, taken_at, total_usd, status, exchanges_read) VALUES (?, ?, ?, 'ok', 1)",
      )
      .bind(id, takenAt, usd),
    db
      .prepare(
        `INSERT INTO snapshot_positions (snapshot_id, account_id, asset, position_type, qty, price_usd, value_usd, stale, protocol)
           VALUES (?, 'bybit', 'USDT', 'wallet', ?, '1', ?, 0, NULL)`,
      )
      .bind(id, usd, usd),
  ];
  await db.batch([
    ...bybitLoaded(db, { trades: Date.now() }),
    ...snapshot(1, Date.UTC(2026, 0, 31, 16, 5), "5000"),
    // Already the 1st of February there.
    ...snapshot(2, Date.UTC(2026, 0, 31, 17, 5), "9999"),
    ...snapshot(3, Date.UTC(2026, 1, 28, 16, 5), "4000"),
  ]);

  await page.goto("/");
  await page.getByRole("link", { name: "Capital" }).click();
  await page.getByRole("button", { name: "Add account" }).click();
  const account = page.getByRole("dialog", { name: "Add an account" });
  await account.getByLabel("Name").fill("Bank");
  await account.getByRole("button", { name: "Add account" }).click();
  await expect(page.getByRole("rowheader", { name: "Bank" })).toBeVisible();

  const form = page.getByRole("dialog", { name: "Add a record" });
  const add = async (day: string, bank: string) => {
    await page.getByRole("button", { name: "Add record" }).click();
    await form.getByLabel("Date").fill(day);
    await form.getByLabel("Bank").fill(bank);
    await form.getByRole("button", { name: "Add record" }).click();
    await expect(form).toBeHidden();
  };
  await add("2026-01-31", "100");
  const records = page.getByRole("table", { name: "Records" });
  await expect(records.getByRole("row", { name: /Jan 31, 2026/ })).toContainText("$5,100.00");

  // 1000 went from the exchange to the bank, and 300 of a salary came there.
  await add("2026-02-28", "1400");
  const february = records.getByRole("row", { name: /Feb 28, 2026/ });
  await expect(february).toContainText("$5,400.00");
  await expect(february).toContainText("+$300.00");
  await expect(page.getByText("$300.00 a month on average")).toBeVisible();

  await page.getByRole("button", { name: "Delete Bank" }).click();
  const asked = page.getByRole("alertdialog", { name: "Delete Bank?" });
  await expect(asked).toContainText("its $1,400.00 will leave your capital and lower Saved");
  await asked.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No accounts yet")).toBeVisible();
  await expect(february).toContainText("$5,400.00");
});

test("five screens fit the navigation of the narrowest phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/capital");
  const links = page.getByRole("navigation", { name: "Screens" }).getByRole("link");
  await expect(links).toHaveCount(5);
  const wider = await page.evaluate<string[]>(
    "[...document.querySelectorAll('nav a')].filter((link) => link.querySelector('span').offsetWidth > link.offsetWidth).map((link) => link.textContent)",
  );
  expect(wider).toEqual([]);
  const width = await page.evaluate<number>("document.documentElement.scrollWidth");
  expect(width).toBe(320);
});
