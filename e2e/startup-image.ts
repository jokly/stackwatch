/**
 * Draws the iPhone's startup image from the splash of index.html, so that the switch from one to
 * the other does not show. Run after a change of the splash or the icon:
 * `pnpm --filter @stackwatch/e2e exec node startup-image.ts`.
 */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";

const worker = join(import.meta.dirname, "../apps/worker");
const browser = await chromium.launch();
// iPhone 17, upright: 1206×2622 pixels at 3 per CSS pixel. Without a script the splash stays.
const page = await browser.newPage({
  viewport: { width: 402, height: 874 },
  deviceScaleFactor: 3,
  javaScriptEnabled: false,
});
await page.setContent(await readFile(join(worker, "index.html"), "utf8"));
await page.screenshot({ path: join(worker, "public/public/startup-iphone-17.png") });
await browser.close();
