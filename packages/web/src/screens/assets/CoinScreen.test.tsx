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

it("tells the chains and contracts of what is in a wallet, and nothing of an exchange", async () => {
  open("/assets/coin/SOL", answers(IN_WALLET));
  expect(await rows("Where it is")).toEqual([
    "BBybit20$3,968.40",
    "FFlexible SavingsBybit Earn4.5$892.89",
    "MMainBase20$3,968.40",
    "MMorphoMainBase · Example Prime · 4Ethereum · 0.54.5$892.89",
  ]);
  const links = within(screen.getByRole("table", { name: "Where it is" })).getAllByRole("link");
  expect(links.map((link) => [link.getAttribute("aria-label"), link.getAttribute("href")])).toEqual(
    [
      ["Open the contract of Example Prime on Base", VAULT],
      ["Open the contract of SOL on Ethereum", COIN],
    ],
  );

  await userEvent.click(screen.getByRole("button", { name: "Hide amounts" }));
  expect((await rows("Where it is")).at(-1)).toBe(
    "MMorphoMainBase · Example Prime · ****Ethereum · ********$****",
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
