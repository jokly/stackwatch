import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { open } from "../../../test/open.tsx";

const ADDRESS = "0x1111111111111111111111111111111111112222";
const MAIN = { accountId: `evm:${ADDRESS}`, address: ADDRESS, name: "Main" };
const READ = { source: "Tracker", chains: ["Ethereum", "Base", "Made-up"] };
const REMOVE = `DELETE wallets/${encodeURIComponent(MAIN.accountId)}`;

/** The screen with these wallets. `sent` gets every change in turn, also a snapshot. */
function settings(
  wallets: object[],
  { missing = null as string | null, answer = () => new Response(null, { status: 204 }) } = {},
) {
  const sent: unknown[] = [];
  const site: Record<string, unknown> = {
    status: { sources: [] },
    balances: { balances: [] },
    wallets: { ...READ, missing, wallets },
    "POST sync": () => {
      sent.push("POST sync");
      return new Response(null, { status: 204 });
    },
  };
  for (const request of ["POST wallets", REMOVE])
    site[request] = (body: unknown) => {
      sent.push(body === undefined ? request : [request, body]);
      return answer();
    };
  open("/settings", site);
  /** What the list has from now on. */
  const now = (changed: object[]) => {
    site["wallets"] = { ...READ, missing, wallets: changed };
  };
  return { sent, now };
}
const press = async (name: string) =>
  userEvent.click((await screen.findAllByRole("button", { name }))[0] as HTMLElement);
/** The form with this address, sent. */
async function add(address: string) {
  await press("Add wallet");
  const form = within(await screen.findByRole("dialog", { name: "Add a wallet" }));
  await userEvent.type(form.getByLabelText("Address"), address);
  await userEvent.click(form.getByRole("button", { name: "Add wallet" }));
  return form;
}

it("adds an address without a name and takes a snapshot with it", async () => {
  const { sent, now } = settings([]);
  expect(await screen.findByText("No wallets")).toBeTruthy();
  now([MAIN]);
  await add(`${ADDRESS} `);
  expect(await screen.findAllByText("Wallet added")).not.toHaveLength(0);
  expect(await screen.findByRole("rowheader", { name: /Main/ })).toBeTruthy();
  expect(sent).toEqual([["POST wallets", { address: ADDRESS, name: "" }], "POST sync"]);
});

it.each([
  ["a private key", "ab".repeat(32)],
  ["a seed phrase", "one two three four five six seven eight nine ten eleven twelve"],
])("%s is not sent anywhere", async (_, secret) => {
  const { sent } = settings([]);
  const form = await add(secret);
  expect(await form.findByText(/never enter it/)).toBeTruthy();
  expect(sent).toEqual([]);
});

it("an address that is refused stays in the form with the reason, and no snapshot is taken", async () => {
  const fields = { address: "This address is in the list already: Main" };
  const { sent } = settings([MAIN], {
    answer: () => Response.json({ error: fields.address, fields }, { status: 422 }),
  });
  const form = await add(ADDRESS);
  expect(await form.findByText(fields.address)).toBeTruthy();
  expect(form.getByLabelText("Address")).toHaveProperty("value", ADDRESS);
  expect(sent).toHaveLength(1);
});

it("disconnects a wallet after a question and takes a snapshot without it", async () => {
  const { sent, now } = settings([MAIN]);
  await press("Disconnect Main");
  now([]);
  const question = within(await screen.findByRole("alertdialog"));
  expect(sent).toEqual([]);
  await userEvent.click(question.getByRole("button", { name: "Disconnect" }));
  expect(await screen.findByText("No wallets")).toBeTruthy();
  expect(sent).toEqual([REMOVE, "POST sync"]);
});

it("names the source and the chains it is told of", async () => {
  settings([]);
  expect(await screen.findByText(/holds on Ethereum, Base, and Made-up counts/)).toBeTruthy();
  await press("About wallets");
  expect(
    await screen.findByText(/Ethereum, Base, and Made-up, as Tracker tells them/),
  ).toBeTruthy();
});

it("says what the source is missing and offers no wallet to add", async () => {
  settings([], { missing: "TRACKER_KEY is not set." });
  expect(await screen.findByText(/TRACKER_KEY is not set/)).toBeTruthy();
  expect(screen.getByText(/need Tracker/)).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Add wallet" })).toBeNull();
});
