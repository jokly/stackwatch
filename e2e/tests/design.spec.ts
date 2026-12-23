import { AxeBuilder } from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, test } from "./stackwatch.ts";

const PHONE = { width: 390, height: 844 };

/** Opens each part of the design page: every component is on one of them. */
async function eachPart(page: Page, check: (part: string) => Promise<void>) {
  await page.goto("/design");
  const links = page.getByRole("navigation", { name: "Screens" }).getByRole("link");
  await expect(links).toHaveCount(6);
  for (const link of await links.all()) {
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
    await check((await link.textContent()) ?? "");
  }
}

test("every component is accessible: contrast, names, roles", async ({ page }) => {
  await eachPart(page, async (part) => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    const found = violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(", ")}`);
    expect(found, part).toEqual([]);
  });
});

test("nothing is wider than the narrowest phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await eachPart(page, async (part) => {
    const width = await page.evaluate<number>("document.documentElement.scrollWidth");
    expect(width, part).toBe(320);
  });
});

test("what can be pressed has the pointer cursor, what is disabled does not", async ({ page }) => {
  await page.goto("/design#controls");
  await page.getByRole("combobox").first().click();
  await expect(page.getByRole("option").first()).toBeVisible();
  const off = ":is(:disabled, [aria-disabled=true], [data-disabled])";
  const pressed = page.locator(`:is(button, [role=radio], [role=option]):not(${off})`);
  for (const one of await pressed.all()) await expect(one).toHaveCSS("cursor", "pointer");
  await expect(page.locator(`button${off}`).first()).toHaveCSS("cursor", "default");
});

test("on a phone a table moves its columns into the details of a row", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await page.goto("/design#numbers");
  const table = page.getByRole("table", { name: "Assets" });
  await expect(table.getByRole("columnheader")).toHaveText(["Asset", "Value", "PnL"]);

  await table.getByRole("button", { name: "Details of Bitcoin" }).click();
  await expect(table.getByRole("definition").first()).toHaveText("0.2184");

  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(table.getByRole("columnheader")).toHaveCount(8);
  await expect(table.getByRole("definition")).toHaveCount(0);
});

test("a trade is filled in from the keyboard alone", async ({ page }) => {
  await page.goto("/design#controls");
  const open = page.getByRole("button", { name: "Add a trade" });
  await open.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Add a trade" });
  await dialog.getByRole("radio", { name: "Buy" }).press("ArrowRight");
  await expect(dialog.getByRole("radio", { name: "Sell" })).toBeChecked();

  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await page.getByRole("option", { name: "Bitcoin" }).press("ArrowDown");
  await page.keyboard.press("Enter");
  const asset = dialog.getByRole("combobox", { name: "Asset" });
  await expect(asset).toHaveText("Ethereum");
  // The list gives the focus back as it goes: a Tab pressed at once would be ahead of it.
  await expect(asset).toBeFocused();

  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(dialog.getByText("Enter an amount above zero")).toBeVisible();
  await page.keyboard.type("0.5");
  await page.keyboard.press("Enter");
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();
});
