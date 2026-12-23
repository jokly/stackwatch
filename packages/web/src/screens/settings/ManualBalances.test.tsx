import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { open } from "../../../test/open.tsx";

const balance = (place: string, asset: string, qty: string) => ({
  accountId: `manual:${place.toLowerCase()}`,
  place,
  asset,
  qty,
  updatedAt: 1000,
});
const done = () => new Response(null, { status: 204 });

/** The screen with these balances. `sent` gets every change in turn, also a snapshot. */
async function settings(balances: object[], answers: Record<string, Response> = {}) {
  const sent: unknown[] = [];
  const site: Record<string, unknown> = {
    status: { sources: [] },
    balances: { balances },
    wallets: { source: "Zerion", chains: ["Base"], missing: null, wallets: [] },
  };
  for (const request of [
    "POST balances",
    "PUT balances/manual%3Aokx/BTC",
    "DELETE balances/manual%3Aokx/BTC",
    "POST sync",
  ])
    site[request] = (body: unknown) => {
      sent.push(body === undefined ? request : [request, body]);
      return answers[request] ?? done();
    };
  open("/settings", site);
  await screen.findByText(balances.length > 0 ? "Quantity" : "No manual balances");
  /** What the list has from now on. */
  const now = (changed: object[]) => {
    site["balances"] = { balances: changed };
  };
  return { sent, now };
}
const press = async (name: string | RegExp) =>
  userEvent.click((await screen.findAllByRole("button", { name }))[0] as HTMLElement);
const dialog = async (name: string) => within(await screen.findByRole("dialog", { name }));
const rows = () => screen.queryAllByRole("rowheader").map((row) => row.textContent);

it("adds a balance and takes a snapshot with it", async () => {
  const { sent, now } = await settings([]);
  now([balance("OKX", "BTC", "0.5")]);
  await press("Add balance");
  const form = await dialog("Add a balance");
  await userEvent.type(form.getByLabelText("Place"), "OKX ");
  await userEvent.type(form.getByLabelText("Coin"), "btc");
  await userEvent.type(form.getByLabelText("Quantity"), "0,5");
  await userEvent.click(form.getByRole("button", { name: "Add balance" }));

  expect(await screen.findAllByText("Balance added")).not.toHaveLength(0);
  expect(rows()).toEqual(["BBTCOKX"]);
  expect(sent).toEqual([
    ["POST balances", { place: "OKX", asset: "BTC", qty: "0.5" }],
    "POST sync",
  ]);
});

it("a balance is saved also when the snapshot after it is not taken", async () => {
  const { sent, now } = await settings([balance("OKX", "BTC", "0.5")], {
    "POST sync": new Response(null, { status: 500 }),
  });
  now([balance("OKX", "BTC", "2")]);
  await press("Change BTC in OKX");
  const form = await dialog("Change BTC in OKX");
  const quantity = form.getByLabelText("Quantity");
  expect(quantity).toHaveProperty("value", "0.5");
  expect(form.queryByText(/a new name is for all/)).toBeNull();
  await userEvent.clear(quantity);
  await userEvent.type(quantity, "2");
  await userEvent.click(form.getByRole("button", { name: "Change" }));

  expect(await screen.findAllByText("Balance changed")).not.toHaveLength(0);
  expect(await screen.findAllByText("Could not take a snapshot")).not.toHaveLength(0);
  expect(screen.queryByRole("dialog", { name: "Change BTC in OKX" })).toBeNull();
  expect(screen.getByRole("cell", { name: "2" })).toBeTruthy();
  expect(sent[0]).toEqual(["PUT balances/manual%3Aokx/BTC", { qty: "2" }]);
});

it("a new name of a place is told to be for all its coins, and a refused one stays", async () => {
  const fields = { place: "Kraken is another place in the list: use a new name" };
  const { sent } = await settings(
    [balance("OKX", "BTC", "0.5"), balance("OKX", "USDT", "50"), balance("Kraken", "BTC", "1")],
    {
      "PUT balances/manual%3Aokx/BTC": Response.json(
        { error: fields.place, fields },
        { status: 422 },
      ),
    },
  );
  await press("Change BTC in OKX");
  const form = await dialog("Change BTC in OKX");
  expect(form.getByText("This place has 2 coins: a new name is for all of them")).toBeTruthy();
  const place = form.getByLabelText("Place");
  expect(place).toHaveProperty("value", "OKX");
  await userEvent.clear(place);
  await userEvent.type(place, "Kraken");
  await userEvent.click(form.getByRole("button", { name: "Change" }));
  expect(await form.findByText(fields.place)).toBeTruthy();
  expect(place).toHaveProperty("value", "Kraken");
  expect(sent).toEqual([["PUT balances/manual%3Aokx/BTC", { place: "Kraken" }]]);
});

it("takes a balance away after a question", async () => {
  const { sent, now } = await settings([balance("OKX", "BTC", "0.5")]);
  now([]);
  await press("Remove BTC in OKX");
  const question = within(await screen.findByRole("alertdialog"));
  expect(sent).toEqual([]);
  await userEvent.click(question.getByRole("button", { name: "Remove" }));
  expect(await screen.findByText("No manual balances")).toBeTruthy();
  expect(sent).toEqual(["DELETE balances/manual%3Aokx/BTC", "POST sync"]);
});

it("a refused balance stays in the form, and no snapshot is taken", async () => {
  const fields = { place: "Balances on Bybit come by themselves: name another place" };
  const refused = Response.json({ error: fields.place, fields }, { status: 422 });
  const { sent } = await settings([], { "POST balances": refused });
  await press("Add balance");
  const form = await dialog("Add a balance");
  await userEvent.type(form.getByLabelText("Place"), "Bybit");
  await userEvent.type(form.getByLabelText("Coin"), "BTC");
  await userEvent.type(form.getByLabelText("Quantity"), "1");
  await userEvent.click(form.getByRole("button", { name: "Add balance" }));
  expect(await form.findByText(fields.place)).toBeTruthy();
  expect(form.getByLabelText("Quantity")).toHaveProperty("value", "1");
  expect(sent).toHaveLength(1);
});
