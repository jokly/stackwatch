import wallets from "@stackwatch/worker/test/bybit/wallets.json" with { type: "json" };
import { expect, test } from "./stackwatch.ts";

test.use({ keys: false });

test("without the keys of an exchange the portfolio is what is written down by hand", async ({
  page,
  sources,
}) => {
  sources["/v5/market/tickers"] = wallets.tickers;
  await page.goto("/settings");
  await expect(page.getByRole("listitem")).toHaveText([/^Prices.*Never synced/]);

  // Nothing is held yet: the sync brings the list of coins a record can be of.
  await page.goto("/assets");
  await page.getByRole("button", { name: "Take the first snapshot" }).click();
  await page.goto("/settings");
  await expect(page.getByRole("listitem")).toHaveText([/^Prices(?!.*Never synced)/]);
  await page.getByRole("button", { name: "Add balance" }).click();
  const balance = page.getByRole("dialog", { name: "Add a balance" });
  await balance.getByLabel("Place").fill("OKX");
  await balance.getByLabel("Coin").fill("SOL");
  await balance.getByLabel("Quantity").fill("5");
  await balance.getByRole("button", { name: "Add balance" }).click();
  await expect(page.getByRole("rowheader", { name: /SOL.*OKX/ })).toBeVisible();

  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByRole("list", { name: "Allocation by place" })).toContainText("OKX$525.00");
  await expect(page.getByRole("alert")).toHaveCount(0);
});
