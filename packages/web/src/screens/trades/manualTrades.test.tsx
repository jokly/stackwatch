import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { open } from "../../../test/open.tsx";

const AT = new Date(2026, 11, 15, 12, 30).getTime();
const trade = (id: number, source: string) => ({
  id,
  source,
  at: AT,
  asset: "ETH",
  side: "buy",
  qty: "0.5",
  priceUsd: "3000",
  quoteAsset: "USDT",
  valueUsd: "1500",
  feeQty: "0",
  feeAsset: "USDT",
  feeUsd: "0",
  executions: 1,
});
const done = () => new Response(null, { status: 204 });
const site = (trades: object[], more: object): Record<string, unknown> => ({
  trades: { trades, next: null },
  "trades/assets": { assets: ["ETH"] },
  ...more,
});

async function openForm(answers: Record<string, unknown>) {
  open("/assets/trades", answers);
  await userEvent.click(await screen.findByRole("button", { name: "Add trade" }));
  const form = within(await screen.findByRole("dialog", { name: "Add a trade" }));
  // "Coin" is also what a fee is paid in.
  const field = (label: string) =>
    form.getByLabelText(label, { selector: "input:not([type=radio])" });
  const type = async (label: string, text: string) => {
    await userEvent.clear(field(label));
    await userEvent.type(field(label), text);
  };
  return {
    form,
    field,
    type,
    add: () => userEvent.click(form.getByRole("button", { name: "Add trade" })),
  };
}

it("sends the trade as it was typed, with a comma from a phone, and shows it in the list", async () => {
  const sent: unknown[] = [];
  const answers = site([], {
    "POST trades": (body: unknown) => {
      sent.push(body);
      answers["trades"] = { trades: [trade(1, "manual")], next: null };
      return done();
    },
  });
  const { form, type, add } = await openForm(answers);
  await type("Coin", " eth");
  await type("Quantity", "0,500000000000000001");
  await type("Price", "3000");
  await type("Fee", "0.001");
  await userEvent.click(form.getByRole("radio", { name: "Coin" }));
  await type("Date", "2026-12-15T12:30");
  await add();

  expect(await screen.findByRole("rowheader", { name: /ETH/ })).toBeTruthy();
  expect(sent).toEqual([
    {
      asset: "ETH",
      side: "buy",
      qty: "0.500000000000000001",
      priceUsd: "3000",
      fee: "0.001",
      feeIn: "coin",
      at: AT,
    },
  ]);
  expect(screen.queryByRole("dialog", { name: "Add a trade" })).toBeNull();
});

it("a reward has no price or fee to fill in, and none in the list", async () => {
  const sent: unknown[] = [];
  const reward = { ...trade(1, "manual"), side: "reward", priceUsd: "0", valueUsd: "0" };
  const answers = site([], {
    "POST trades": (body: unknown) => {
      sent.push(body);
      answers["trades"] = { trades: [reward], next: null };
      return done();
    },
  });
  const { form, type, add } = await openForm(answers);
  await type("Price", "-");
  await userEvent.click(form.getByRole("radio", { name: "Reward" }));
  expect(form.queryByLabelText("Price")).toBeNull();
  expect(form.queryByLabelText("Fee")).toBeNull();
  await type("Coin", "eth");
  await type("Quantity", "0.5");
  await type("Date", "2026-12-15T12:30");
  await add();

  expect(await screen.findByText("Reward added")).toBeTruthy();
  expect(sent).toEqual([{ asset: "ETH", side: "reward", qty: "0.5", at: AT }]);
  const row = within((await screen.findByRole("rowheader", { name: /ETH/ })).closest("tr")!);
  expect(row.getByText("Reward")).toBeTruthy();
  // Nothing was paid: no price, total, fee or coin it was paid in.
  expect(row.queryByText(/\$|USDT/)).toBeNull();
});

it("shows at the fields what is missing and what the server refused, and keeps the rest", async () => {
  const error = "Bybit does not trade NOPE for USDT";
  const answers = site([], {
    "POST trades": () => Response.json({ error, fields: { asset: error } }, { status: 422 }),
  });
  const { form, field, type, add } = await openForm(answers);
  await type("Coin", "nope");
  await add();
  const quantity = form.getByLabelText("Quantity");
  expect(await form.findAllByText("Enter a number, like 0.0184")).toHaveLength(2);
  expect(quantity.getAttribute("aria-invalid")).toBe("true");

  await type("Quantity", "2");
  await type("Price", "10");
  await add();
  expect(await form.findByText(error)).toBeTruthy();
  expect(document.activeElement).toBe(field("Coin"));
  expect(quantity).toHaveProperty("value", "2");
});

it("a failure that is not about a field stands in the form", async () => {
  const answers = site([], { "POST trades": () => new Response(null, { status: 500 }) });
  const { form, type, add } = await openForm(answers);
  await type("Coin", "ETH");
  await type("Quantity", "2");
  await type("Price", "10");
  await add();
  expect((await form.findByRole("alert")).textContent).toBe(
    "The trade was not addedThe server answered 500",
  );
});

it("only a manual trade can be deleted, after a question", async () => {
  const answers = site([trade(2, "manual"), trade(1, "bybit")], {
    "DELETE trades/2": () => {
      answers["trades"] = { trades: [trade(1, "bybit")], next: null };
      return done();
    },
  });
  open("/assets/trades", answers);
  const buttons = await screen.findAllByRole("button", { name: /^Delete/ });
  expect(buttons).toHaveLength(1);

  await userEvent.click(buttons[0] as HTMLElement);
  const question = within(await screen.findByRole("alertdialog"));
  expect(screen.getAllByRole("rowheader", { hidden: true })).toHaveLength(2);
  await userEvent.click(question.getByRole("button", { name: "Delete" }));
  // Twice: on the screen and for a screen reader.
  expect(await screen.findAllByText("Trade deleted")).not.toHaveLength(0);
  expect(screen.getAllByRole("rowheader")).toHaveLength(1);
});

it("says that the only trade is deleted, though its table is gone by then", async () => {
  const coins = Promise.withResolvers<object>();
  const answers = site([trade(2, "manual")], {
    "DELETE trades/2": () => {
      answers["trades"] = { trades: [], next: null };
      answers["trades/assets"] = coins.promise;
      return done();
    },
  });
  open("/assets/trades", answers);
  await userEvent.click(await screen.findByRole("button", { name: /^Delete/ }));
  const question = within(await screen.findByRole("alertdialog"));
  await userEvent.click(question.getByRole("button", { name: "Delete" }));
  await waitFor(() => expect(screen.queryByRole("rowheader", { hidden: true })).toBeNull());
  coins.resolve({ assets: [] });
  expect(await screen.findAllByText("Trade deleted")).not.toHaveLength(0);
});

it("tells the server's reason when the trade is not there any more", async () => {
  const answers = site([trade(2, "manual")], {
    "DELETE trades/2": () => Response.json({ error: "There is no such trade" }, { status: 404 }),
  });
  open("/assets/trades", answers);
  await userEvent.click(await screen.findByRole("button", { name: /^Delete/ }));
  const question = within(await screen.findByRole("alertdialog"));
  await userEvent.click(question.getByRole("button", { name: "Delete" }));
  expect(await screen.findAllByText("There is no such trade")).not.toHaveLength(0);
});

it("a pasted number with thousands is refused, not read as a thousand times less", async () => {
  const { form, add } = await openForm(site([], {}));
  await userEvent.click(form.getByLabelText("Price"));
  await userEvent.paste("65,000");
  await add();
  expect(form.getByLabelText("Price")).toHaveProperty("value", "65,000");
  expect(form.getByLabelText("Price").getAttribute("aria-invalid")).toBe("true");
});
