import type { Capital } from "@stackwatch/contract/capital";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { open } from "../../../test/open.tsx";

type CapitalRecord = Capital["records"][number];
const DOUBTS = {
  before: null,
  tradesLoading: false,
  untold: [],
  unpriced: [],
  differing: [],
  notEntered: [],
  appeared: [],
  gone: [],
};
const DECEMBER: CapitalRecord = {
  id: 1,
  day: "2025-12-31",
  capitalUsd: "26500",
  snapshot: { takenAt: new Date(2025, 11, 31, 23, 5).getTime(), partial: false, old: false },
  amounts: [
    { accountId: 1, name: "Bank", usd: "2600" },
    { accountId: 2, name: "PayPal", usd: null },
  ],
  change: null,
};
const JANUARY: CapitalRecord = {
  id: 2,
  day: "2026-01-31",
  capitalUsd: "26800",
  snapshot: { takenAt: new Date(2026, 0, 31, 23, 5).getTime(), partial: false, old: false },
  amounts: [
    { accountId: 1, name: "Bank", usd: "2900" },
    { accountId: 2, name: "PayPal", usd: "450.5" },
  ],
  change: {
    changeUsd: "300",
    coinsUsd: "-250",
    stablesUsd: "30",
    savedUsd: "520",
    doubts: {
      ...DOUBTS,
      notEntered: [{ account: "PayPal", day: "2025-12-31", looks: "saved" }],
    },
  },
};
const CAPITAL: Capital = {
  accounts: [
    { id: 1, name: "Bank" },
    { id: 3, name: "Cash" },
  ],
  records: [JANUARY, DECEMBER],
  total: {
    since: "2025-12-31",
    changeUsd: "300",
    coinsUsd: "-250",
    stablesUsd: "30",
    savedUsd: "520",
    savedMonthlyUsd: "521.5",
  },
};
afterEach(() => {
  vi.useRealTimers();
});
const site = (capital: Partial<Capital> = {}, more: object = {}): Record<string, unknown> => ({
  "snapshots/latest": { snapshot: { takenAt: Date.now(), status: "ok" } },
  status: { sources: [] },
  capital: { ...CAPITAL, ...capital },
  ...more,
});
const done = () => new Response(null, { status: 204 });
const row = async (name: RegExp) =>
  within((await screen.findByRole("rowheader", { name })).closest("tr") as HTMLElement);
const press = async (name: string) => userEvent.click(await screen.findByRole("button", { name }));

it("shows the capital, what changed it, and why a row is inexact", async () => {
  open("/capital", site());
  expect(await screen.findByText("26,800")).toBeTruthy();
  expect(screen.getByText("Since Dec 31, 2025").parentElement?.textContent).toContain("+$300.00");
  expect(screen.getByText("$521.50 a month on average")).toBeTruthy();

  const january = await row(/Jan 31, 2026/);
  expect(january.getAllByRole("cell").map((cell) => cell.textContent)).toEqual([
    "$26,800.00",
    "+$300.00",
    "−$250.00",
    "+$30.00",
    "+$520.00",
    "",
    "",
  ]);
  expect((await row(/Dec 31, 2025/)).getAllByText("—")).toHaveLength(4);

  await press("About what is inexact on Jan 31, 2026");
  expect(await screen.findByText(/PayPal is not written down on Dec 31, 2025/)).toBeTruthy();
});

it("a new record starts with the amounts of the last one and sends the day as it is here", async () => {
  const sent: unknown[] = [];
  open(
    "/capital",
    site({}, { "POST capital/records": (body: unknown) => (sent.push(body), done()) }),
  );
  await press("Add record");
  const form = within(await screen.findByRole("dialog", { name: "Add a record" }));
  expect(form.getByLabelText<HTMLInputElement>("Bank").value).toBe("2900");
  // It is in no record yet, and a deleted one is not asked for.
  expect(form.getByLabelText<HTMLInputElement>("Cash").value).toBe("");
  expect(form.queryByLabelText("PayPal")).toBeNull();

  await userEvent.clear(form.getByLabelText("Date"));
  await userEvent.type(form.getByLabelText("Date"), "2026-02-28");
  await userEvent.clear(form.getByLabelText("Bank"));
  await userEvent.type(form.getByLabelText("Bank"), "3000.50");
  await userEvent.click(form.getByRole("button", { name: "Add record" }));
  expect(await screen.findByText("Record added")).toBeTruthy();
  expect(sent).toEqual([
    {
      day: "2026-02-28",
      from: new Date(2026, 1, 28).getTime(),
      to: new Date(2026, 2, 1).getTime(),
      amounts: [
        { accountId: 1, usd: "3000.50" },
        { accountId: 3, usd: null },
      ],
    },
  ]);
});

it("says what snapshot a record of today takes, and that money moved later is wrong in it", async () => {
  const now = new Date(2026, 1, 1, 12).getTime();
  vi.useFakeTimers({ now, toFake: ["Date"] });
  const takenAt = new Date(2026, 1, 1, 11, 5).getTime();
  const today = { ...JANUARY, day: "2026-02-01" };
  open(
    "/capital",
    site(
      { records: [today, DECEMBER] },
      { "snapshots/latest": { snapshot: { takenAt, status: "ok" } } },
    ),
  );
  await press("Add record");
  const added = within(await screen.findByRole("dialog", { name: "Add a record" }));
  expect(added.getByText(/^Crypto is as of Feb 1, 2026, 11:05.*take a new snapshot/)).toBeTruthy();
  fireEvent.change(added.getByLabelText("Date"), { target: { value: "2026-01-30" } });
  expect(added.queryByText(/Crypto is as of/)).toBeNull();
  await userEvent.click(added.getByRole("button", { name: "Cancel" }));

  await press("Change Feb 1, 2026");
  const changed = within(await screen.findByRole("dialog", { name: "Change Feb 1, 2026" }));
  expect(changed.getByText(/^Saving takes the last snapshot, of Feb 1, 2026, 11:05/)).toBeTruthy();
  await userEvent.click(changed.getByRole("button", { name: "Cancel" }));

  await press("Change Dec 31, 2025");
  const past = within(await screen.findByRole("dialog", { name: "Change Dec 31, 2025" }));
  expect(past.getByText(/^Crypto stays as of Dec 31, 2025, 23:05/)).toBeTruthy();
});

it("a record is changed with the accounts it has, and the refusal stands at the date", async () => {
  const refused = { error: "Wrong", fields: { day: "There is a record of this day already" } };
  open(
    "/capital",
    site({}, { "PUT capital/records/2": () => Response.json(refused, { status: 422 }) }),
  );
  await press("Change Jan 31, 2026");
  const form = within(await screen.findByRole("dialog", { name: "Change Jan 31, 2026" }));
  expect(form.getByLabelText<HTMLInputElement>("PayPal").value).toBe("450.5");
  await userEvent.type(form.getByLabelText("PayPal"), "x");
  await userEvent.click(form.getByRole("button", { name: "Change" }));
  expect(await form.findByText("Enter a number, like 0.0184")).toBeTruthy();

  await userEvent.type(form.getByLabelText("PayPal"), "{Backspace}");
  await userEvent.click(form.getByRole("button", { name: "Change" }));
  expect(await form.findByText("There is a record of this day already")).toBeTruthy();
});

it("says what happens to the money before an account or a record is deleted", async () => {
  const gone: string[] = [];
  open(
    "/capital",
    site(
      {},
      {
        "DELETE capital/accounts/1": () => (gone.push("Bank"), done()),
        "DELETE capital/records/1": () => (gone.push("December"), done()),
      },
    ),
  );
  await press("Delete Bank");
  let asked = within(await screen.findByRole("alertdialog", { name: "Delete Bank?" }));
  expect(asked.getByText(/\$2,900\.00 will leave your capital and lower Saved/)).toBeTruthy();
  await userEvent.click(asked.getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(gone).toEqual(["Bank"]));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

  await press("Delete Dec 31, 2025");
  asked = within(await screen.findByRole("alertdialog", { name: "Delete Dec 31, 2025?" }));
  await userEvent.click(asked.getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(gone).toEqual(["Bank", "December"]));
});

it("a new account next to old records asks for its amount there", async () => {
  open("/capital", site());
  await press("Add account");
  const form = within(await screen.findByRole("dialog", { name: "Add an account" }));
  expect(form.getByText(/enter it in the earlier records too/)).toBeTruthy();
  await userEvent.click(form.getByRole("button", { name: "Add account" }));
  expect(await form.findByText("Enter a name")).toBeTruthy();
});

it("with no records it says where to start, and no number is a zero", async () => {
  open("/capital", site({ accounts: [], records: [], total: null }));
  expect(await screen.findByText("No records yet")).toBeTruthy();
  expect(screen.getByText("No accounts yet")).toBeTruthy();
  expect(screen.queryByText(/\$0/)).toBeNull();
});

it("what is not known is a dash, with the reason next to the date", async () => {
  const unknown = {
    ...JANUARY,
    snapshot: { ...JANUARY.snapshot, partial: true, old: true },
    change: {
      changeUsd: "300",
      coinsUsd: null,
      stablesUsd: null,
      savedUsd: null,
      doubts: {
        ...DOUBTS,
        before: { day: DECEMBER.day, ...DECEMBER.snapshot, partial: true, old: true },
        tradesLoading: true,
        untold: ["USDT in Aave"],
        unpriced: ["GIFT"],
      },
    },
  };
  open("/capital", site({ records: [unknown, DECEMBER], total: null }));
  expect((await row(/Jan 31, 2026/)).getAllByText("—")).toHaveLength(3);
  expect(screen.getByText("The trade history is not complete yet")).toBeTruthy();
  await press("About what is inexact on Jan 31, 2026");
  expect((await screen.findAllByRole("listitem")).map((one) => one.textContent)).toEqual([
    "There was no snapshot that day: crypto is as of Jan 31, 2026, 23:05.",
    expect.stringContaining("A source did not answer that day"),
    expect.stringContaining("not loaded yet"),
    "Crypto of the record before is as of Dec 31, 2025, 23:05: what happened between then and Dec 31, 2025 is counted here.",
    expect.stringContaining("A source did not answer for the record before, Dec 31, 2025"),
    expect.stringMatching(/GIFT.*What your coins brought is not known without it\.$/),
    "Stables is without USDT in Aave: that income is not known yet.",
  ]);
});

it("an answer that did not come can be asked for again", async () => {
  const answers = site();
  const { capital } = answers;
  delete answers["capital"];
  open("/capital", answers);
  expect((await screen.findByRole("alert")).textContent).toContain("Could not load the capital");
  answers["capital"] = capital;
  await press("Try again");
  expect(await screen.findByText("26,800")).toBeTruthy();
});
