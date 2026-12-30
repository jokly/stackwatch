import apiKey from "@stackwatch/worker/test/bybit/apiKey.json" with { type: "json" };
import wallets from "@stackwatch/worker/test/bybit/wallets.json" with { type: "json" };
import morpho from "@stackwatch/worker/test/zerion/morpho.json" with { type: "json" };
import positions from "@stackwatch/worker/test/zerion/positions.json" with { type: "json" };
import transactions from "@stackwatch/worker/test/zerion/transactions.json" with { type: "json" };
import type { Page } from "@playwright/test";
import { bybitLoaded, expect, MCP_TOKEN, test } from "./stackwatch.ts";

const ADDRESS = "0xabcdef0123456789abcdef0123456789abcdef01";

/** Bybit with 0.7 ETH in Funding, and nothing else. */
function onBybit(sources: Record<string, object>) {
  sources["/v5/user/query-api"] = apiKey;
  sources["/v5/execution/list"] = { retCode: 0, result: { list: [] } };
  sources["/v5/account/wallet-balance"] = { retCode: 0, result: { list: [] } };
  sources["/v5/asset/transfer/query-account-coins-balance"] = {
    retCode: 0,
    result: { balance: [{ coin: "ETH", walletBalance: "0.7" }] },
  };
  sources["/v5/market/tickers"] = wallets.tickers;
}

async function addWallet(page: Page) {
  await page.goto("/settings");
  await page.getByRole("button", { name: "Add wallet" }).click();
  const form = page.getByRole("dialog", { name: "Add a wallet" });
  await form.getByLabel("Address").fill(ADDRESS);
  await form.getByLabel("Name").fill("Main");
  await form.getByRole("button", { name: "Add wallet" }).click();
  await expect(page.getByRole("rowheader", { name: /Main/ })).toBeVisible();
}

test("a wallet added by its address is in the numbers until it is disconnected", async ({
  page,
  sources,
}) => {
  onBybit(sources);
  sources[`/v1/wallets/${ADDRESS}/positions/`] = positions;
  await addWallet(page);

  await page.getByRole("link", { name: "Assets" }).click();
  const assets = page.getByRole("table", { name: "Assets" });
  // 0.7 on Bybit at 4100 and 0.3 in the wallet at 3000.
  await expect(assets.getByRole("row", { name: /ETH/ })).toContainText("$3,770.00");
  await page.getByRole("link", { name: "Stables" }).click();
  await expect(
    page.getByRole("table", { name: "Deposits" }).getByRole("row", { name: /Superform/ }),
  ).toContainText("$1,250.00");

  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Disconnect Main" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByText("No wallets")).toBeVisible();
  await page.getByRole("link", { name: "Assets" }).click();
  await expect(assets.getByRole("rowheader")).toHaveText([/ETH/]);
  await expect(assets.getByRole("row", { name: /ETH/ })).toContainText("$2,870.00");
});

test("a transfer into a protocol is found in the wallet's history, and may be left out", async ({
  page,
  sources,
  db,
}) => {
  // The trades are loaded: in their first load the history is not looked through.
  await db.batch(bybitLoaded(db, { trades: Date.now() - 3_600_000 }));
  onBybit(sources);
  sources[`/v1/wallets/${ADDRESS}/positions/`] = morpho;
  // One page: the fence answers by the path, and the next page has the same one.
  sources[`/v1/wallets/${ADDRESS}/transactions/`] = { ...transactions, links: {} };
  await addWallet(page);

  await page.getByRole("link", { name: "Stables" }).click();
  const found = page.getByRole("table", { name: "Transfers" }).getByRole("row", { name: /Morpho/ });
  await expect(found).toContainText("Put in");
  await expect(found).toContainText("1,000 USDC");
  await expect(found.getByText("Found")).toBeVisible();
  await expect(found.getByRole("link", { name: /^Open the transaction/ })).toHaveAttribute(
    "href",
    `https://basescan.org/tx/0x${"1".padStart(64, "0")}`,
  );
  await found.getByRole("button", { name: /^Don't count/ }).click();
  await expect(found.getByText("Not counted")).toBeVisible();
});

test("the chain and the contract of a deposit are on its screens and in MCP", async ({
  page,
  request,
  sources,
}) => {
  onBybit(sources);
  sources[`/v1/wallets/${ADDRESS}/positions/`] = morpho;
  await addWallet(page);
  const url = "https://basescan.org/address/0xbeef0e0834849acc03f0089f01f4f1eeb06873c9";
  const name = "Open the contract of Steakhouse Prime USDC on Base";

  await page.getByRole("link", { name: "Stables" }).click();
  const deposits = page.getByRole("table", { name: "Deposits" });
  await expect(deposits.getByRole("rowheader", { name: /Morpho/ })).toHaveText(
    "MMorphoUSDC · Main",
  );
  await expect(deposits.getByRole("link", { name })).toHaveCount(0);
  await deposits.getByRole("button", { name: "Details of USDC in Morpho, Main" }).click();
  await expect(deposits.getByRole("listitem")).toHaveText(["Base · Steakhouse Prime USDC1,000"]);
  await expect(deposits.getByRole("link", { name })).toHaveAttribute("href", url);
  // The rest is in the columns of a wide table.
  await expect(deposits.getByRole("definition")).toHaveCount(0);

  // A phone: the same, and nothing is wider than the screen.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(deposits.getByRole("definition").first()).toBeVisible();
  await page.goto("/assets/coin/USDC");
  const places = page.getByRole("table", { name: "Where it is" });
  await places.getByRole("button", { name: "Details of Morpho, Main" }).click();
  await expect(places.getByRole("link", { name })).toHaveAttribute("href", url);
  await expect(places.getByRole("link", { name })).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate("document.documentElement.scrollWidth")).toBe(390);
  await page.goto("/assets/coin/ETH");
  // Only the wallet has something to open, not Bybit.
  await expect(places.getByRole("rowheader")).toHaveCount(2);
  await expect(places.getByRole("button")).toHaveCount(1);

  const answer = await request.post("/mcp", {
    headers: {
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${MCP_TOKEN}`,
    },
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: { name: "get_positions", arguments: { group_by: "account" } },
    },
  });
  expect(await answer.text()).toContain(
    String.raw`\"receiptName\":\"Steakhouse Prime USDC\",\"receiptUrl\":\"${url}\"`,
  );
});
