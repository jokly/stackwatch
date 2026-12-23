import { expect, test } from "./stackwatch.ts";

test("the dashboard shows a source's last error from the database", async ({ page, db }) => {
  await db
    .prepare("INSERT INTO sync_state (source, last_error, last_error_at) VALUES (?, ?, ?)")
    .bind("bybit", "HTTP 503", 1_797_300_000_000)
    .run();

  await page.goto("/settings");

  await expect(page.getByRole("listitem")).toHaveText([/^Bybit.*HTTP 503/, /^Prices/]);
});

test("a screen's address opens the app, an unknown API path does not", async ({
  page,
  request,
}) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveText([
    /^Bybit.*Never synced/,
    /^Prices.*Never synced/,
  ]);

  const response = await request.get("/api/settings");
  expect(response.status()).toBe(404);
  expect(response.headers()["content-type"]).toContain("application/json");
});
