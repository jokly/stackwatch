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

test("the chart of a price is read by a tap and the keys, with the trades on it", async ({
  browser,
  site,
  sources,
  db,
}) => {
  const DAY = 24 * 3_600_000;
  const today = Math.floor(Date.now() / DAY) * DAY;
  const add = db.prepare(
    `INSERT INTO trades (account_id, source, asset, side, qty, price_usd, quote_asset, fee_qty, fee_asset, fee_usd, ts)
     VALUES ('bybit', 'bybit', 'SOL', ?, ?, '200', 'USDT', '0', 'USDT', '0', ?)`,
  );
  await db.batch([
    ...bybitLoaded(db),
    add.bind("buy", "1.5", today - DAY + 3_600_000),
    add.bind("buy", "2.5", today - DAY + 7_200_000),
    add.bind("sell", "3", today - 3 * DAY),
  ]);
  const list = Array.from({ length: 30 }, (_, i) =>
    [today - i * DAY, 200 - i, 205 - i, 190 - i, 201 - i, 1, 1].map(String),
  );
  sources["/v5/market/kline"] = { retCode: 0, result: { list } };

  const context = await browser.newContext({
    baseURL: site.url,
    hasTouch: true,
    timezoneId: "UTC",
    viewport: { width: 320, height: 640 },
  });
  const page = await context.newPage();
  const outside: string[] = [];
  page.on("request", (request) => {
    const { origin } = new URL(request.url());
    if (origin !== new URL(site.url).origin && origin !== "null") outside.push(request.url());
  });
  await page.goto("/assets/coin/SOL");
  const chart = page.getByRole("slider", { name: "Price of SOL" });
  await expect(chart).toHaveAttribute("aria-valuemax", "29");
  await expect(chart).toHaveAttribute("aria-valuetext", /: \$201\.00$/);

  await chart.press("ArrowLeft");
  const readout = page.getByText("Bought 1.5 at $200.00");
  await expect(readout).toBeVisible();
  await expect(chart).toHaveAttribute(
    "aria-valuetext",
    /: \$200\.00; Bought 1\.5 at \$200\.00, .*01:00; Bought 2\.5 at \$200\.00, .*02:00$/,
  );
  await chart.press("Escape");
  await expect(readout).toBeHidden();

  // What a tap reads stays after the finger is gone, until a tap elsewhere.
  await chart.tap({ position: { x: 2, y: 100 } });
  await expect(chart).toHaveAttribute("aria-valuenow", "0");
  await expect(page.getByText("$172.00")).toBeVisible();
  await page.getByRole("heading", { name: "Price", exact: true }).tap();
  await expect(page.getByText("$172.00")).toBeHidden();

  // The address of the app and the coin are not told to who made the library.
  const logo = page.getByTitle("Charting by TradingView");
  await expect(logo).toHaveAttribute("href", "https://www.tradingview.com/");
  await logo.click({ trial: true });

  await page.getByRole("button", { name: "Hide amounts" }).click();
  await chart.press("ArrowLeft");
  await expect(page.getByText("Bought **** at $200.00")).toHaveCount(2);
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBe(320);
  expect(outside).toEqual([]);
  await context.close();
});

test("the chart of a coin taken off Bybit says so, and stays when a later request fails", async ({
  page,
  sources,
  db,
}) => {
  await db.batch(bybitLoaded(db));
  const DAY = 24 * 3_600_000;
  const last = Date.UTC(2026, 4, 28);
  const list = Array.from({ length: 30 }, (_, i) =>
    [last - i * DAY, 200 - i, 205 - i, 190 - i, 201 - i, 1, 1].map(String),
  );
  sources["/v5/market/kline"] = { retCode: 0, result: { list } };
  await page.goto("/assets/coin/SOL");
  const chart = page.getByRole("slider", { name: "Price of SOL" });
  await expect(chart).toHaveAttribute("aria-valuetext", "May 28, 2026: $201.00");
  await expect(page.getByText("Last price on Bybit: May 2026")).toBeVisible();

  delete sources["/v5/market/kline"];
  // As when a person comes back to the tab.
  await page.evaluate("window.dispatchEvent(new Event('visibilitychange'))");
  const error = page.getByRole("alert").filter({ hasText: "Could not load the prices" });
  await expect(error).toBeVisible();
  await expect(chart).toBeVisible();
  await page.getByRole("radio", { name: "1W" }).click();
  await expect(chart).toBeHidden();
  await expect(error).toBeVisible();
});
