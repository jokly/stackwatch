import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { open } from "../../../test/open.tsx";

const HELD = {
  asset: "SOL",
  qty: "24.5",
  priceUsd: "198.42",
  valueUsd: "4861.29",
  share: "0.75",
  stale: false,
  averagePriceUsd: "142.1",
  unrealizedPnl: { usd: "1379.84", ratio: "0.39634" },
  tradesQty: null,
  investedUsd: "3481.45",
};
const SOL = {
  historyComplete: true,
  held: HELD,
  averagePriceUsd: "142.1",
  averageSellPriceUsd: "180",
  realizedPnlUsd: "151.2",
  positions: [
    {
      account: { id: "bybit", name: "Bybit" },
      protocol: null,
      type: "wallet",
      qty: "20",
      valueUsd: "3968.4",
      stale: false,
      parts: null,
    },
    {
      account: { id: "bybit-earn", name: "Bybit Earn" },
      protocol: "Flexible Savings",
      type: "deposit",
      qty: "4.5",
      valueUsd: "892.89",
      stale: false,
      parts: null,
    },
  ],
};
const sell = {
  id: 7,
  source: "bybit",
  at: Date.UTC(2026, 11, 15, 12),
  asset: "SOL",
  side: "sell",
  qty: "4",
  priceUsd: "180",
  quoteAsset: "USDT",
  valueUsd: "720",
  feeQty: "0.72",
  feeAsset: "USDT",
  feeUsd: "0.72",
  executions: 1,
};
const deposit = {
  id: 3,
  exchange: "Bybit",
  kind: "deposit",
  direction: "in",
  state: "done",
  at: Date.UTC(2026, 11, 10, 12),
  asset: "SOL",
  qty: "3.5",
  feeQty: "0",
  chain: "SOL",
  address: null,
  wallet: null,
  txId: "tx",
};
const page = (list: object[]) => ({ trades: list, next: null });
const moves = (list: object[]) => ({
  moves: list,
  next: null,
  history: { complete: true, syncedTo: 1000 },
});
const answers = (coin: object, trades: object[] = [sell], moved: object[] = [deposit]) => ({
  "assets/SOL": coin,
  "assets/SOL/prices?period=3M": { lastDay: null, points: [] },
  "trades?asset=SOL": page(trades),
  "moves?asset=SOL": moves(moved),
  "snapshots/latest": { snapshot: { takenAt: Date.now(), status: "ok" } },
  status: { sources: [] },
});

/** Each number with its name, as a person reads them: the share comes first. */
const stats = async () => {
  const grid = (await screen.findByText("Share")).parentElement?.parentElement;
  return [...(grid?.children ?? [])].map((stat) => stat.textContent);
};
const rows = async (table: string) =>
  within(await screen.findByRole("table", { name: table }))
    .getAllByRole("rowheader")
    .map((row) => row.parentElement?.textContent);

it("tells what a coin is worth, what it brought, where it lies, its trades and its moves", async () => {
  open("/assets/coin/SOL", answers(SOL));
  expect(await screen.findByRole("heading", { level: 1, name: "SOL" })).toBeTruthy();
  expect(await screen.findByText("24.5 SOL at $198.42")).toBeTruthy();
  expect(await stats()).toEqual([
    "Share75.0%",
    "Average buy price$142.10",
    "Invested$3,481.45",
    "Unrealized PnL+$1,379.84+39.63%",
    "Average sell price$180.00",
    "Realized PnL+$151.20",
  ]);
  expect(await rows("Where it is")).toEqual([
    "BBybit20$3,968.40",
    "FFlexible SavingsBybit Earn4.5$892.89",
  ]);
  expect(await screen.findByRole("table", { name: "Trades" })).toBeTruthy();
  expect(await screen.findByRole("table", { name: "Deposits and withdrawals" })).toBeTruthy();
});

const VAULT = `https://basescan.org/address/0x${"a1".repeat(20)}`;
const COIN = `https://etherscan.io/address/0x${"c0".repeat(20)}`;
const IN_WALLET = {
  ...SOL,
  positions: [
    ...SOL.positions,
    {
      ...SOL.positions[0],
      account: { id: "evm:0x1", name: "Main" },
      parts: [{ chain: "Base", qty: "20", name: null, url: null }],
    },
    {
      ...SOL.positions[1],
      account: { id: "evm:0x1", name: "Main" },
      protocol: "Morpho",
      parts: [
        { chain: "Base", qty: "4", name: "Example Prime", url: VAULT },
        { chain: "Ethereum", qty: "0.5", name: null, url: COIN },
      ],
    },
  ],
};

it("opens the chains and contracts of what is in a wallet, and has nothing to open of an exchange", async () => {
  open("/assets/coin/SOL", answers(IN_WALLET));
  expect(await rows("Where it is")).toEqual([
    "BBybit20$3,968.40",
    "FFlexible SavingsBybit Earn4.5$892.89",
    "MMain20$3,968.40",
    "MMorphoMain4.5$892.89",
  ]);
  const table = within(screen.getByRole("table", { name: "Where it is" }));
  expect(table.getAllByRole("button").map((button) => button.getAttribute("aria-label"))).toEqual([
    "Details of Main",
    "Details of Morpho, Main",
  ]);
  expect(table.queryByRole("listitem")).toBeNull();
  const parts = () => table.getAllByRole("listitem").map((part) => part.textContent);

  await userEvent.click(table.getByRole("button", { name: "Details of Main" }));
  expect(parts()).toEqual(["Base20"]);
  await userEvent.click(table.getByRole("button", { name: "Details of Morpho, Main" }));
  expect(parts()).toEqual(["Base20", "Base · Example Prime4", "Ethereum0.5"]);
  const links = table.getAllByRole("link");
  expect(links.map((link) => [link.getAttribute("aria-label"), link.getAttribute("href")])).toEqual(
    [
      ["Open the contract of Example Prime on Base", VAULT],
      ["Open the contract of SOL on Ethereum", COIN],
    ],
  );
});

it("hides the quantities of the parts in the private mode", async () => {
  open("/assets/coin/SOL", answers(IN_WALLET));
  await userEvent.click(await screen.findByRole("button", { name: "Hide amounts" }));
  await userEvent.click(await screen.findByRole("button", { name: "Details of Morpho, Main" }));
  expect(screen.getAllByRole("listitem").map((part) => part.textContent)).toEqual(
    expect.arrayContaining(["Base · Example Prime****", "Ethereum****"]),
  );
});

it("of a stablecoin, or a coin never traded, shows what there is and no empty parts", async () => {
  const usdt = { ...HELD, averagePriceUsd: null, unrealizedPnl: null, investedUsd: null };
  const coin = { ...SOL, held: usdt, averagePriceUsd: null, averageSellPriceUsd: null };
  open("/assets/coin/SOL", answers({ ...coin, realizedPnlUsd: null }, [], []));
  expect(await stats()).toEqual(["Share75.0%"]);
  expect(await rows("Where it is")).toHaveLength(2);
  // Loading, each list would have its heading.
  await screen.findByText("24.5 SOL at $198.42");
  expect(screen.queryByRole("heading", { name: /Trades|Deposits/ })).toBeNull();
});

it("hides its amounts and quantities in the private mode, but not the prices and ratios", async () => {
  open("/assets/coin/SOL", answers(SOL));
  await userEvent.click(await screen.findByRole("button", { name: "Hide amounts" }));
  expect(await screen.findByText("**** SOL at $198.42")).toBeTruthy();
  expect(await stats()).toEqual([
    "Share75.0%",
    "Average buy price$142.10",
    "Invested$****",
    "Unrealized PnL+$****+39.63%",
    "Average sell price$180.00",
    "Realized PnL+$****",
  ]);
  expect(await rows("Where it is")).toEqual([
    "BBybit****$****",
    "FFlexible SavingsBybit Earn****$****",
  ]);
});

/** The prices are asked for once more, a second later, before it is an error. */
const failed = () => screen.findByRole("alert", {}, { timeout: 4000 });

it("says when there is no history of the price, and keeps another period in the address", async () => {
  const asked = { ...answers(SOL), "assets/SOL/prices?period=1Y": { lastDay: null, points: [] } };
  const router = open("/assets/coin/SOL", asked);
  expect(await screen.findByText("No price history")).toBeTruthy();
  await userEvent.click(screen.getByRole("radio", { name: "1Y" }));
  expect(router.state.location.search).toEqual({ period: "1Y" });
  expect(await screen.findByText("No price history")).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("a price that did not come can be asked for again, and the rest of the card is there", async () => {
  const { "assets/SOL/prices?period=3M": good, ...asked } = answers(SOL);
  const site: Record<string, unknown> = asked;
  open("/assets/coin/SOL", site);
  expect((await failed()).textContent).toContain("Could not load the prices");
  expect(await rows("Where it is")).toHaveLength(2);
  site["assets/SOL/prices?period=3M"] = good;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No price history")).toBeTruthy();
});

it("prices that came stay under the error of a later request, but not for another period", async () => {
  const site: Record<string, unknown> = answers(SOL);
  open("/assets/coin/SOL", site);
  await screen.findByText("No price history");
  delete site["assets/SOL/prices?period=3M"];
  await userEvent.click(screen.getByRole("radio", { name: "1W" }));
  expect((await failed()).textContent).toContain("Could not load the prices");
  expect(screen.queryByText("No price history")).toBeNull();

  await userEvent.click(screen.getByRole("radio", { name: "3M" }));
  expect(await screen.findByText("No price history")).toBeTruthy();
  expect((await failed()).textContent).toContain("Could not load the prices");
  expect(screen.getByText("No price history")).toBeTruthy();
});
