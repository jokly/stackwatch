import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { open } from "../../../test/open.tsx";

const SOL = {
  asset: "SOL",
  qty: "24.5",
  priceUsd: "198.42",
  valueUsd: "4861.29",
  share: "0.75",
  stale: false,
  averagePriceUsd: "142.1",
  unrealizedPnl: { usd: "1379.84", ratio: "0.39634" },
  tradesQty: null,
};
const USDT_LOAN = {
  ...SOL,
  asset: "USDT",
  qty: "-2000",
  priceUsd: "1",
  valueUsd: "-2000",
  share: "-0.31",
  averagePriceUsd: null,
  unrealizedPnl: null,
};
const GIFT = { ...USDT_LOAN, asset: "GIFT", qty: "7", priceUsd: null, valueUsd: null, share: null };
const LOADED = { complete: true, syncedTo: 1000 };
const bybit = (message: string | null, history: object = LOADED) => ({
  sources: [
    {
      source: "bybit",
      name: "Bybit",
      asksKey: true,
      lastOkAt: null,
      error: message && { message, at: 1 },
      history,
      key: null,
    },
  ],
});
const snapshot = (status: string, takenAt = Date.now()) => ({ snapshot: { takenAt, status } });
const answers = (assets: object[], more: object = {}) => ({
  assets: { historyComplete: true, assets },
  "snapshots/latest": snapshot("ok"),
  status: bybit(null),
  ...more,
});

const rows = async () => {
  const table = within(await screen.findByRole("table", { name: "Assets" }));
  await table.findAllByRole("rowheader");
  return table
    .getAllByRole("row")
    .slice(1)
    .map((row) => [...row.children].map((cell) => cell.textContent).join(" | "));
};
const names = async () => (await rows()).map((row) => row.split(" | ")[0]);
const snapshotSays = () => screen.findByRole("status");

it("shows the assets from the largest, a debt below zero, a dash where there is no number", async () => {
  open("/assets", answers([GIFT, USDT_LOAN, SOL]));
  expect(await rows()).toEqual([
    "SSOL | 24.5 | $198.42 | $4,861.29 | 75.0% | $142.10 | +$1,379.84 | +39.63% | ",
    "UUSDTLoan | −2,000 | $1.00 | −$2,000.00 | −31.0% | — | — | — | ",
    "GGIFT | 7 | — | — | — | — | — | — | ",
  ]);
  expect(screen.queryByText(/differ from the trades|not complete|carried over/)).toBeNull();
  expect(screen.queryByText(/Loaded up to/)).toBeNull();
});

it("puts away what is worth less than a dollar either way, but not what has something to say", async () => {
  const crumbs = { ...SOL, asset: "PEPE", valueUsd: "0.99", share: "0" };
  const owed = { ...USDT_LOAN, asset: "USDC", qty: "-0.5", valueUsd: "-0.5", share: "0" };
  const differing = { ...crumbs, asset: "DOGE", tradesQty: "300" };
  open("/assets", answers([crumbs, owed, differing, GIFT, SOL]));
  expect(await names()).toEqual(["SSOL", "DDOGE", "GGIFT", "Hidden (2) Under $1"]);

  await userEvent.click(screen.getByRole("button", { name: /Hidden \(2\)/ }));
  expect(await names()).toEqual([
    "SSOL",
    "PPEPE",
    "DDOGE",
    "UUSDCLoan",
    "GGIFT",
    "Hide (2) Under $1",
  ]);
});

it("a row opens the card of its coin, also one put away as crumbs", async () => {
  const crumbs = { ...SOL, asset: "PEPE", valueUsd: "0.99", share: "0" };
  const router = open("/assets", answers([crumbs, SOL]));
  await userEvent.click(await screen.findByRole("cell", { name: "$198.42" }));
  expect(router.state.location.pathname).toBe("/assets/coin/SOL");

  router.history.back();
  await userEvent.click(await screen.findByRole("button", { name: /Hidden \(1\)/ }));
  await userEvent.click(screen.getByRole("link", { name: "PEPE" }));
  expect(router.state.location.pathname).toBe("/assets/coin/PEPE");
});

it("says where the trades tell another quantity and while a part of them is missing", async () => {
  const assets = [{ ...SOL, tradesQty: "21.3" }, USDT_LOAN];
  const status = bybit(null, { complete: false, syncedTo: Date.UTC(2025, 2, 12, 12) });
  const router = open(
    "/assets",
    answers([], { assets: { historyComplete: false, assets }, status }),
  );
  expect(await screen.findByText("You hold 24.5 SOL, the trades add up to 21.3")).toBeTruthy();
  expect(screen.getByText("The trade history is not complete yet")).toBeTruthy();
  expect(await screen.findByText("Loaded up to Mar 12, 2025")).toBeTruthy();
  expect(screen.getAllByRole("img", { name: "Differs from the trades" })).toHaveLength(1);

  await userEvent.click(screen.getByRole("button", { name: "Deposits and withdrawals of SOL" }));
  expect(router.state.location.pathname).toBe("/assets/trades");
  expect(router.state.location.search).toEqual({ asset: "SOL" });
  expect(router.state.location.hash).toBe("moves");
});

it("says which values are old and why", async () => {
  open(
    "/assets",
    answers([{ ...SOL, stale: true }], {
      "snapshots/latest": snapshot("partial"),
      status: bybit("Bybit did not answer"),
    }),
  );
  expect((await rows())[0]).toContain("$4,861.29, carried over");
  expect((await snapshotSays()).textContent).toBe("Partial snapshot");
  expect(await screen.findByText("Bybit did not answer")).toBeTruthy();
});

it("says that the trades did not come when the balances did", async () => {
  open("/assets", answers([SOL], { status: bybit("Bybit answered HTTP 502") }));
  expect(await screen.findByText("The last sync did not bring everything")).toBeTruthy();
  expect(screen.getByText("Bybit answered HTTP 502")).toBeTruthy();
});

it("without a snapshot offers to take one and says why the last try gave none", async () => {
  open(
    "/assets",
    answers([], { "snapshots/latest": { snapshot: null }, status: bybit("No key is set") }),
  );
  expect(await screen.findByRole("button", { name: "Take the first snapshot" })).toBeTruthy();
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Could not take the first snapshotNo key is set",
  );
});

it("a request that failed can be tried again", async () => {
  const given = answers([SOL]);
  const { assets, ...others } = given;
  const site: Record<string, unknown> = others;
  open("/assets", site);
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load the assets");

  site.assets = assets;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await rows()).toHaveLength(1);
  expect(screen.queryByRole("alert")).toBeNull();
});

/** Opens the screen; a `POST` gets these statuses in turn, and after the first 200 the answers change. */
async function refresh(statuses: number[], after: Record<string, unknown>) {
  const site: Record<string, unknown> = answers([SOL]);
  open("/assets", site);
  await rows();
  const getFromSite = globalThis.fetch;
  const calls: string[] = [];
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => {
    if (init?.method !== "POST") return getFromSite(url);
    calls.push(url);
    const status = statuses[calls.length - 1] ?? 500;
    if (status !== 200) return Promise.resolve(new Response(null, { status }));
    Object.assign(site, after);
    return Promise.resolve(Response.json({ exchanges: 2 }));
  });
  await userEvent.click(screen.getByRole("button", { name: "Take a snapshot now" }));
  return calls;
}

it("Refresh calls again while the server's place is refused, the fourth call is the final", async () => {
  const calls = await refresh(
    // The snapshot, then the histories of two exchanges: what broke in one does not stop the other.
    [503, 503, 503, 200, 500, 503, 204],
    answers([SOL, USDT_LOAN]),
  );
  expect(await screen.findByText("USDT")).toBeTruthy();
  // Then the histories, and the charts of the new snapshot are counted.
  expect(calls).toEqual([
    "/api/sync",
    "/api/sync",
    "/api/sync",
    "/api/sync?final=true",
    "/api/sync/history?exchange=0",
    "/api/sync/history?exchange=1",
    "/api/sync/history?exchange=1",
    "/api/snapshots/count",
  ]);
});

it("a refresh that broke says so, also on the next screen", async () => {
  const calls = await refresh([500], {});
  await userEvent.click(screen.getByRole("link", { name: "Trades" }));
  // Twice: on the screen and for a screen reader.
  expect(await screen.findAllByText("Could not take a snapshot")).not.toHaveLength(0);
  expect(screen.getAllByText("The server answered 500")).not.toHaveLength(0);
  expect(calls).toHaveLength(1);
});
