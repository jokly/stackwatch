import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, onTestFinished, vi } from "vitest";
import { open } from "../../../test/open.tsx";

const trade = (id: number, change: object = {}) => ({
  id,
  source: "bybit",
  at: Date.UTC(2026, 11, 15, 12),
  asset: "BTC",
  side: "buy",
  qty: "0.0184",
  priceUsd: "103870",
  quoteAsset: "USDT",
  valueUsd: "1911.208",
  feeQty: "0.0000184",
  feeAsset: "BTC",
  feeUsd: "1.911208",
  executions: 1,
  ...change,
});
const page = (trades: object[], next: string | null = null) => ({ trades, next });
const HISTORY = { complete: true, syncedTo: 1000 };
const moves = (list: object[], change: object = {}) => ({
  moves: list,
  next: null,
  history: HISTORY,
  ...change,
});
/** What the screen asks for besides the trades. */
const SCREEN = { "trades/assets": { assets: ["BTC", "SOL"] }, moves: moves([]) };
const bybit = (change: object) => ({
  status: {
    sources: [
      {
        source: "bybit",
        name: "Bybit",
        asksKey: true,
        lastOkAt: 1000,
        error: null,
        history: { complete: false, syncedTo: Date.UTC(2025, 2, 12, 12) },
        key: null,
        ...change,
      },
    ],
  },
});
/** The trades in the table, without the header. */
const rows = async () => {
  const table = await screen.findByRole("table", { name: "Trades" });
  await within(table).findAllByRole("rowheader");
  return within(table)
    .getAllByRole("rowheader")
    .map((row) => row.textContent);
};

it("the filters live in the address, and the list is what the server gave for them", async () => {
  const router = open("/assets/trades?asset=SOL", {
    ...SCREEN,
    "trades?asset=SOL": page([trade(2, { asset: "SOL" })]),
    "trades?asset=SOL&side=sell": page([]),
    trades: page([trade(1), trade(2, { asset: "SOL" })]),
  });
  expect(await rows()).toEqual([expect.stringContaining("SOL")]);
  expect(screen.getByRole("combobox", { name: "Coin" }).textContent).toContain("SOL");

  await userEvent.click(screen.getByRole("radio", { name: "Sell" }));
  expect(await screen.findByText("No trades match the filters")).toBeTruthy();
  expect(router.state.location.search).toEqual({ asset: "SOL", side: "sell" });

  await userEvent.click(screen.getByRole("button", { name: "Show all trades" }));
  expect(await rows()).toHaveLength(2);
  expect(router.state.location.search).toEqual({});
});

it("takes the days of the address whole, and the fees of all their trades", async () => {
  // Midnights of Dec 1 and of Dec 16: the tests run in UTC.
  const days = "from=1796083200000&to=1797379200000";
  const router = open("/assets/trades?asset=BTC&from=2026-12-01&to=2026-12-15", {
    ...SCREEN,
    [`trades?asset=BTC&${days}`]: page([trade(1)], "20-1"),
    [`trades/fees?asset=BTC&${days}`]: { feesUsd: "48.215" },
    "trades?asset=BTC": page([trade(1), trade(2)]),
  });
  expect(await rows()).toHaveLength(1);
  // Of all of them, not of the page that is loaded.
  expect(await screen.findByText("$48.22")).toBeTruthy();
  expect(screen.getByText("Of the trades that match")).toBeTruthy();

  await userEvent.click(screen.getByRole("button", { name: "Clear the dates" }));
  expect(await rows()).toHaveLength(2);
  expect(router.state.location.search).toEqual({ asset: "BTC" });
});

it("says that the dates are backwards and asks for nothing with them", async () => {
  // A request with the dates would be an error: the answers have none for it.
  const router = open("/assets/trades?asset=BTC&from=2026-12-16&to=2026-12-15", {
    ...SCREEN,
    "trades?asset=BTC": page([trade(1)]),
  });
  expect(await screen.findByText("The start date is later than the end date")).toBeTruthy();
  expect(screen.queryByText("Could not load the trades")).toBeNull();
  expect(screen.queryByRole("table", { name: "Trades" })).toBeNull();
  expect(screen.queryByText("Fees paid")).toBeNull();

  await userEvent.click(screen.getByRole("button", { name: "Show all dates" }));
  expect(await rows()).toHaveLength(1);
  expect(router.state.location.search).toEqual({ asset: "BTC" });
});

it("one day in both dates is that day whole", async () => {
  open("/assets/trades?from=2026-12-15&to=2026-12-15", {
    ...SCREEN,
    "trades?from=1797292800000&to=1797379200000": page([trade(1)]),
  });
  expect(await rows()).toHaveLength(1);
});

const at = (day: number, hour: number) => Date.UTC(2026, 11, day, hour);

it("one heading a day, also where a page ends inside one", async () => {
  open("/assets/trades", {
    ...SCREEN,
    trades: page(
      [trade(4, { at: at(15, 18) }), trade(3, { at: at(15, 9) }), trade(2, { at: at(14, 20) })],
      "1-2",
    ),
    "trades?before=1-2": page([trade(1, { at: at(14, 8) })]),
  });
  await userEvent.click(await screen.findByRole("button", { name: "Show older trades" }));
  await waitFor(async () => expect(await rows()).toHaveLength(4));
  expect(screen.getAllByText(/^Dec \d+, 2026$/).map((day) => day.textContent)).toEqual([
    "Dec 15, 2026",
    "Dec 14, 2026",
  ]);
  expect(screen.getByRole("rowheader", { name: /BTC.*08:00/ })).toBeTruthy();
});

it("a filter typed wrong is no filter", async () => {
  open("/assets/trades?side=hold", { ...SCREEN, trades: page([trade(1)]) });
  expect(await rows()).toHaveLength(1);
});

it("adds the older trades under the ones there are, also after a failure", async () => {
  const answers: Record<string, unknown> = { ...SCREEN, trades: page([trade(2)], "20-2") };
  open("/assets/trades", answers);
  await userEvent.click(await screen.findByRole("button", { name: "Show older trades" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load the trades");
  expect(await rows()).toHaveLength(1);

  answers["trades?before=20-2"] = page([trade(1, { asset: "SOL" })]);
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("SOL")).toBeTruthy();
  expect(await rows()).toHaveLength(2);
  expect(screen.queryByRole("button", { name: "Show older trades" })).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("says the list is not whole while the history loads", async () => {
  open("/assets/trades", { ...SCREEN, trades: page([]), ...bybit({}) });
  expect(await screen.findByText("The trade history is still loading")).toBeTruthy();
  expect(screen.getByText("Loaded up to Mar 12, 2025")).toBeTruthy();
  expect(await screen.findByText("No trades yet")).toBeTruthy();
});

it("says why the history does not load", async () => {
  const error = { message: "Bybit: the API key has expired (33004)", at: 2000 };
  open("/assets/trades", { ...SCREEN, trades: page([trade(1)]), ...bybit({ error }) });
  expect(await screen.findByText(error.message)).toBeTruthy();
  expect(screen.queryByText("The trade history is still loading")).toBeNull();
});

it("does not pass the list off as whole when the status is not known", async () => {
  open("/assets/trades", { ...SCREEN, trades: page([trade(1)]) });
  expect(await screen.findByText("Could not check whether all trades are loaded")).toBeTruthy();
  expect(await rows()).toHaveLength(1);
});

/** What the opened details say under this name, a text per row. */
const inDetails = (name: string) =>
  screen
    .queryAllByRole("term")
    .filter((term) => term.textContent === name)
    .map((term) => term.nextSibling?.textContent);

it("says how many executions an order had, and a fee of several coins in dollars", async () => {
  const several = trade(2, { asset: "SOL", executions: 4, feeQty: null, feeAsset: null });
  open("/assets/trades", { ...SCREEN, trades: page([several, trade(1)]) });
  await userEvent.click(await screen.findByRole("button", { name: /^Details of Buy SOL/ }));
  expect(inDetails("Executions")).toEqual(["4"]);
  expect(inDetails("Fee")).toEqual(["$1.91"]);

  // One execution is nothing to tell.
  await userEvent.click(screen.getByRole("button", { name: /^Details of Buy BTC/ }));
  expect(inDetails("Fee")).toEqual(["$1.91", "0.0000184 BTC"]);
  expect(inDetails("Executions")).toEqual(["4"]);
  expect(screen.getAllByRole("cell", { name: "—" })).toHaveLength(1);
});

const move = (id: number, change: object = {}) => ({
  id,
  exchange: "Bybit",
  kind: "deposit",
  direction: "in",
  state: "done",
  at: Date.UTC(2026, 11, 15, 12),
  asset: "SOL",
  qty: "3.5",
  feeQty: "0",
  chain: "SOL",
  address: null,
  wallet: null,
  txId: "tx",
  ...change,
});

it("shows the deposits and withdrawals of the coin chosen, under the trades", async () => {
  open("/assets/trades?asset=SOL", {
    ...SCREEN,
    "trades?asset=SOL": page([]),
    "moves?asset=SOL": moves(
      [
        move(2, {
          kind: "withdrawal",
          direction: "out",
          state: "pending",
          qty: "1.25",
          feeQty: "0.01",
          chain: "BASE",
          address: "0x00000000000000000000000000000000000000ab",
          wallet: "Main wallet",
        }),
        move(1),
      ],
      { history: { complete: false, syncedTo: Date.UTC(2019, 0, 5, 12) } },
    ),
  });
  const table = await screen.findByRole("table", { name: "Deposits and withdrawals" });
  await within(table).findAllByRole("rowheader");
  const [withdrawal, deposit] = within(table).getAllByRole("row").slice(1);
  expect(withdrawal?.textContent).toContain("In progress");
  expect(withdrawal?.textContent).toContain("Withdrawal");
  expect(withdrawal?.textContent).toContain("−1.25");
  expect(withdrawal?.textContent).toContain("Main wallet");
  expect(deposit?.textContent).toContain("+3.5");
  expect(screen.getByText("The history of deposits and withdrawals is still loading")).toBeTruthy();
  expect(screen.getByText("Loaded up to Jan 5, 2019")).toBeTruthy();
});

it("says when a coin has no deposits or withdrawals", async () => {
  open("/assets/trades?asset=BTC", {
    ...SCREEN,
    "trades?asset=BTC": page([trade(1)]),
    "moves?asset=BTC": moves([]),
  });
  expect(await screen.findByText("No deposits or withdrawals of BTC")).toBeTruthy();
  expect(screen.queryByText(/still loading/)).toBeNull();
});

it("an address to the deposits and withdrawals scrolls to them once both lists are there", async () => {
  const scroll = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(() => {});
  onTestFinished(() => scroll.mockRestore());
  const { promise: trades, resolve } = Promise.withResolvers<object>();
  open("/assets/trades?asset=SOL#moves", {
    ...SCREEN,
    "trades?asset=SOL": trades,
    "moves?asset=SOL": moves([move(1)]),
  });
  await screen.findByRole("table", { name: "Deposits and withdrawals" });
  await act(async () => {});
  // The trades coming in would push them down again.
  expect(scroll).not.toHaveBeenCalled();
  resolve(page([trade(1, { asset: "SOL" })]));
  await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));
  const [place] = scroll.mock.contexts as Element[];
  expect(place?.querySelector("h2")?.textContent).toBe("Deposits and withdrawals");
});
