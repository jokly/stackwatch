import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { open } from "../../../test/open.tsx";

const DAY = 24 * 3_600_000;
const source = (change: object) => ({
  source: "bybit",
  name: "Bybit",
  lastOkAt: null,
  error: null,
  history: null,
  asksKey: true,
  key: null,
  ...change,
});
const ZERION = { source: "zerion", name: "Zerion", asksKey: false };
const KEY = { checkedAt: 1000, expiresAt: null, term: "valid", readOnly: true };

const NOTHING_ELSE = {
  balances: { balances: [] },
  wallets: { source: "Zerion", chains: ["Base"], missing: null, wallets: [] },
};

async function shown(change: object) {
  open("/settings", { status: { sources: [source(change)] }, ...NOTHING_ELSE });
  return (await screen.findByRole("listitem")).textContent;
}

it("shows the error of a source whose last sync failed", async () => {
  expect(
    await shown({ ...ZERION, lastOkAt: 1000, error: { message: "HTTP 503", at: 2000 } }),
  ).toMatch(/^Zerion.*HTTP 503$/);
});

it("does not call a source that never synced synced", async () => {
  expect(await shown(ZERION)).toBe("ZerionNever synced");
});

it("shows how far the history is loaded until it is", async () => {
  const history = { complete: false, syncedTo: Date.UTC(2025, 2, 12, 12) };
  expect(await shown({ history })).toContain("Loaded up to Mar 12, 2025");
});

it("a key that only reads and has no end is nothing to worry about", async () => {
  expect(await shown({ key: KEY })).toContain("The API key does not expire");
  expect(screen.queryByText(/Make a new read-only key/)).toBeNull();
});

it("warns before the key's end", async () => {
  const key = { ...KEY, expiresAt: Date.now() + 9.5 * DAY, term: "expiring" };
  expect(await shown({ key })).toContain("The API key expires in 9 days");
});

it("says when the key has expired", async () => {
  const key = { ...KEY, expiresAt: Date.UTC(2026, 11, 1, 12), term: "expired" };
  expect(await shown({ key })).toContain("The API key expired on Dec 1, 2026");
  expect(screen.getByText("The API key has expired")).toBeTruthy();
});

it("warns of a key that can do more than read", async () => {
  expect(await shown({ key: { ...KEY, readOnly: false } })).toContain(
    "The API key can do more than read",
  );
});

it("says that the check of the key failed, once the source has synced", async () => {
  expect(await shown({ lastOkAt: 1000 })).toContain("Could not check the API key");
});

it("says the answer has another shape, without the validator's report, and asks again", async () => {
  const answers: Record<string, unknown> = {
    status: { sources: [{ source: "bybit" }] },
    ...NOTHING_ELSE,
  };
  open("/settings", answers);
  expect((await screen.findByRole("alert")).textContent).toBe(
    "Could not load the statusThe server's answer has another shapeTry again",
  );
  answers["status"] = { sources: [source({})] };
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Never synced")).toBeTruthy();
});

it("each exchange is by its name, one that tells only of its coins without details", async () => {
  const history = { complete: false, syncedTo: null };
  const other = { source: "other", name: "Other", lastOkAt: Date.now(), asksKey: false };
  open("/settings", {
    status: { sources: [source({ history }), source(other)] },
    ...NOTHING_ELSE,
  });
  const [first, second] = await screen.findAllByRole("listitem");
  expect(first?.textContent).toBe("BybitNever syncedTrade historyLoading");
  expect(second?.textContent).toMatch(/^OtherSynced.{0,20}$/);
});
