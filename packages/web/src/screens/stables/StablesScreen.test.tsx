import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { open } from "../../../test/open.tsx";

const AT = new Date(2026, 11, 15, 12, 30).getTime();
const SKY = { accountId: "0x1", protocol: "Sky", asset: "sUSDS" };
const SAVINGS = {
  accountId: "bybit-earn",
  account: "Bybit Earn",
  protocol: "Flexible Savings",
  asset: "USDT",
  qty: "2000",
  valueUsd: "2000",
  stale: false,
  parts: null as object[] | null,
  days: 30,
  income: { usd: "8.2", apy: "0.0512" },
  paidIn: "USDT",
  byHand: false,
};
const SHARES = {
  ...SAVINGS,
  ...SKY,
  account: "Main",
  qty: "149",
  valueUsd: "150.5",
  days: 3,
  income: null,
  paidIn: "USDS",
  byHand: true,
};
const STABLES = {
  totalUsd: "2190.5",
  depositsUsd: "2150.5",
  idleUsd: "40",
  income: { usd: "8.2", apy: "0.0512", days: 30, since: 1 },
  deposits: [SAVINGS, SHARES],
};
const transfer = {
  id: 7,
  account: "Main",
  protocol: "Sky",
  asset: "sUSDS",
  direction: "in",
  qty: "50",
  paidIn: "USDS",
  at: AT,
  url: null,
  counted: true,
};
const bar = (day: string, usd: string | null, paidUsd = "0", grownUsd = "0") => ({
  day,
  usd,
  paidUsd,
  grownUsd,
});
const BARS = {
  unit: "day",
  bars: [
    bar("2026-12-13", null),
    bar("2026-12-14", "2.5", "1.5", "1"),
    bar("2026-12-15", "-0.5", "0", "-0.5"),
  ],
  untold: ["USDT in Flexible Savings"],
};
const site = (stables: object | null = {}, more: object = {}): Record<string, unknown> => ({
  "snapshots/latest": { snapshot: stables && { takenAt: Date.now(), status: "ok" } },
  status: { sources: [] },
  "stables?period=1M": { stables: stables && { ...STABLES, ...stables } },
  transfers: { transfers: [], unmatched: [] },
  "stables/income?period=1M": { income: stables && BARS },
  ...more,
});
const done = () => new Response(null, { status: 204 });
const row = async (name: RegExp) =>
  within((await screen.findByRole("rowheader", { name })).closest("tr") as HTMLElement);
/** The number at the top with its name and note; the table has a column of the same name. */
const income = async () =>
  (await screen.findByText("Income", { selector: "div" })).parentElement?.textContent;

it("shows the total, the income with its days and APY, and why a new deposit has none", async () => {
  open("/stables", site());
  expect(await screen.findByText("2,190")).toBeTruthy();
  expect(await income()).toContain("+$8.20Over 30 days");
  expect(screen.getAllByText("5.12%")).not.toHaveLength(0);
  expect((await row(/Flexible Savings/)).getByText("+$8.20")).toBeTruthy();
  expect((await row(/Sky/)).getByText("3 of 7 days")).toBeTruthy();
});

it("opens the chain and the contract of a deposit of a wallet, under its other details", async () => {
  const url = `https://etherscan.io/address/0x${"a3".repeat(20)}`;
  const parts = [{ chain: "Ethereum", qty: "149", name: null, url }];
  open("/stables", site({ deposits: [SAVINGS, { ...SHARES, parts }] }));
  expect((await screen.findByRole("rowheader", { name: /Sky/ })).textContent).toBe(
    "SSkysUSDS · Main",
  );
  const table = within(screen.getByRole("table", { name: "Deposits" }));
  expect(table.getByRole("link", { name: "sUSDS" }).getAttribute("href")).toBe(
    "/assets/coin/sUSDS",
  );
  await userEvent.click(
    table.getByRole("button", { name: "Details of USDT in Flexible Savings, Bybit Earn" }),
  );
  expect(table.queryByRole("listitem")).toBeNull();

  await userEvent.click(table.getByRole("button", { name: "Details of sUSDS in Sky, Main" }));
  const part = table.getByRole("listitem");
  expect(part.textContent).toBe("Ethereum149");
  const link = within(part).getByRole("link", { name: "Open the contract of sUSDS on Ethereum" });
  expect(link.getAttribute("href")).toBe(url);
});

it("too little data and a history that is loading are said, not shown as a zero", async () => {
  const loading = { income: null, deposits: [{ ...SAVINGS, days: null, income: null }] };
  open(
    "/stables",
    site(
      { income: null, deposits: [SHARES] },
      { "stables?period=1W": { stables: { ...STABLES, ...loading } } },
    ),
  );
  expect(await income()).toContain("—Less than 7 days of data");
  await userEvent.click(screen.getByRole("radio", { name: "1W" }));
  expect(await screen.findByText("The history is loading")).toBeTruthy();
  expect((await row(/Flexible Savings/)).getByText("Loading")).toBeTruthy();
});

it("keeps the period in the address", async () => {
  const year = { ...STABLES, income: { usd: "99", apy: "0.04", days: 258, since: 1 } };
  const router = open("/stables", site({}, { "stables?period=1Y": { stables: year } }));
  await userEvent.click(await screen.findByRole("radio", { name: "1Y" }));
  expect(await screen.findByText("Over 258 days")).toBeTruthy();
  expect(router.state.location.search).toEqual({ period: "1Y" });
});

it("before the first snapshot offers to take one", async () => {
  open("/stables", site(null));
  expect(await screen.findByRole("button", { name: "Take the first snapshot" })).toBeTruthy();
});

it("an answer that did not come can be asked for again", async () => {
  const answers = site({ depositsUsd: "0", income: null, deposits: [] });
  const { "stables?period=1M": good } = answers;
  delete answers["stables?period=1M"];
  open("/stables", answers);
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load the stablecoin");
  answers["stables?period=1M"] = good;
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("No deposits in stablecoins")).toBeTruthy();
});

it("asks for transfers only where an exchange does not tell the interest itself", async () => {
  open("/stables", site({ deposits: [SAVINGS] }));
  expect(await screen.findByRole("rowheader", { name: /Flexible Savings/ })).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Add transfer" })).toBeNull();
});

async function openForm(answers: Record<string, unknown>) {
  open("/stables", answers);
  await userEvent.click(await screen.findByRole("button", { name: "Add transfer" }));
  return within(await screen.findByRole("dialog", { name: "Add a transfer" }));
}

it("sends what was taken out, of the deposit that was chosen, and shows it in the list", async () => {
  const sent: unknown[] = [];
  const aave = { ...SHARES, protocol: "Aave", asset: "USDC", paidIn: "USDC" };
  const answers = site(
    { deposits: [aave, SAVINGS, SHARES] },
    {
      "POST transfers": (body: unknown) => {
        sent.push(body);
        answers["transfers"] = { transfers: [{ ...transfer, direction: "out" }], unmatched: [] };
        return done();
      },
    },
  );
  const form = await openForm(answers);
  await userEvent.click(form.getByRole("combobox"));
  expect(screen.getAllByRole("option")).toHaveLength(2);
  await userEvent.click(screen.getByRole("option", { name: "sUSDS in Sky, Main" }));
  // Shares are paid for with another coin.
  expect(form.getByText("USDS")).toBeTruthy();
  await userEvent.click(form.getByRole("radio", { name: "Taken out" }));
  await userEvent.type(form.getByLabelText("Amount"), "50");
  await userEvent.clear(form.getByLabelText("Date"));
  await userEvent.type(form.getByLabelText("Date"), "2026-12-15T12:30");
  await userEvent.click(form.getByRole("button", { name: "Add transfer" }));

  expect((await row(/Dec 15, 2026, 12:30/)).getByText("50 USDS")).toBeTruthy();
  expect(sent).toEqual([{ deposit: SKY, direction: "out", qty: "50", at: AT }]);
});

it("what the server refused stands at its field", async () => {
  const error = "There has been no such deposit in the snapshots";
  const form = await openForm(
    site(
      {},
      {
        "POST transfers": () =>
          Response.json({ error, fields: { deposit: error } }, { status: 422 }),
      },
    ),
  );
  await userEvent.type(form.getByLabelText("Amount"), "50");
  await userEvent.click(form.getByRole("button", { name: "Add transfer" }));
  expect(await form.findByText(error)).toBeTruthy();
  expect(form.queryByRole("alert")).toBeNull();
});

it("a transfer is deleted after a question, also when its deposit is gone", async () => {
  const answers = site(
    { deposits: [SAVINGS] },
    {
      transfers: { transfers: [transfer], unmatched: [] },
      "DELETE transfers/7": () => {
        answers["transfers"] = { transfers: [], unmatched: [] };
        return done();
      },
    },
  );
  open("/stables", answers);
  await userEvent.click(await screen.findByRole("button", { name: /^Delete Put in 50 USDS/ }));
  const question = within(await screen.findByRole("alertdialog"));
  await userEvent.click(question.getByRole("button", { name: "Delete" }));
  expect(await screen.findAllByText("Transfer deleted")).not.toHaveLength(0);
  await waitFor(() => expect(screen.queryByRole("table", { name: "Transfers" })).toBeNull());
});

it("a transfer found in a wallet's history links to its transaction, and may be left out", async () => {
  const sent: unknown[] = [];
  const found = { ...transfer, url: "https://basescan.org/tx/0x01" };
  const answers = site(
    { deposits: [SHARES] },
    {
      transfers: { transfers: [found], unmatched: [] },
      "PUT transfers/7/counted": (body: unknown) => {
        sent.push(body);
        answers["transfers"] = { transfers: [{ ...found, counted: false }], unmatched: [] };
        return done();
      },
    },
  );
  open("/stables", answers);
  const shown = await row(/Dec 15, 2026, 12:30/);
  expect(shown.getByText("Found")).toBeTruthy();
  expect(shown.queryByRole("button", { name: /^Delete/ })).toBeNull();
  const link = shown.getByRole("link", { name: /^Open the transaction of Put in 50 USDS/ });
  expect(link.getAttribute("href")).toBe("https://basescan.org/tx/0x01");

  await userEvent.click(shown.getByRole("button", { name: /^Don't count Put in 50 USDS/ }));
  expect(await shown.findByText("Not counted")).toBeTruthy();
  expect(sent).toEqual([{ counted: false }]);
});

it("a transaction that looks like a transfer is shown until it is dismissed", async () => {
  const transaction = { id: 3, account: "Main", url: "https://etherscan.io/tx/0x02", at: AT };
  const answers = site(
    { deposits: [SAVINGS] },
    {
      transfers: { transfers: [], unmatched: [transaction] },
      "DELETE transfers/unmatched/3": () => {
        answers["transfers"] = { transfers: [], unmatched: [] };
        return done();
      },
    },
  );
  open("/stables", answers);
  expect(await screen.findByText("1 transaction looks like a transfer")).toBeTruthy();
  const name = "the transaction of Main, Dec 15, 2026, 12:30";
  expect(screen.getByRole("link", { name: `Open ${name}` }).getAttribute("href")).toBe(
    transaction.url,
  );
  await userEvent.click(screen.getByRole("button", { name: `Dismiss ${name}` }));
  await waitFor(() => expect(screen.queryByText("1 transaction looks like a transfer")).toBeNull());
});

it("reads the income bar by bar with its parts, a loss below zero and a day not known as such", async () => {
  open("/stables", site());
  const chart = await screen.findByRole("slider", { name: "Stablecoin income" });
  expect(screen.getByRole("heading", { name: "Income by day" })).toBeTruthy();
  expect(chart.getAttribute("aria-valuetext")).toBe(
    "Dec 15, 2026: −$0.50, Exchanges $0.00 · Protocols −$0.50",
  );
  chart.focus();
  await userEvent.keyboard("{ArrowLeft}");
  expect(chart.getAttribute("aria-valuetext")).toBe(
    "Dec 14, 2026: +$2.50, Exchanges $1.50 · Protocols +$1.00",
  );
  await userEvent.keyboard("{Home}");
  expect(chart.getAttribute("aria-valuetext")).toBe("Dec 13, 2026: Not known");
  expect(
    screen.getByText("Without what cannot be told yet: USDT in Flexible Savings"),
  ).toBeTruthy();
});
