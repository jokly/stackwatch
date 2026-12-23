import { Stables } from "@stackwatch/contract/stables";
import { Status } from "@stackwatch/contract/status";
import { Transfers } from "@stackwatch/contract/transfers";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loaded } from "../../test/rows.ts";
import { api, sync } from "../../test/api.ts";
import { bybitAnswers } from "../../test/bybit/fake.ts";
import { askedOfZerion, fullPage, refused, zerionAnswers } from "../../test/zerion/fake.ts";
import morpho from "../../test/zerion/morpho.json";
import recorded from "../../test/zerion/transactions.json";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** A week before the deposit in the recorded history. */
const CONNECTED = Date.UTC(2026, 11, 8, 12);
const MAIN = "0xAbCdef0123456789aBCDEF0123456789abCDef01";
const main = MAIN.toLowerCase();
const DEPOSIT_TX = `https://basescan.org/tx/0x${"1".padStart(64, "0")}`;

beforeEach(async () => {
  vi.useFakeTimers({ now: CONNECTED, toFake: ["Date"] });
  bybitAnswers({ funding: { retCode: 0, result: { balance: [] } } });
  await api("POST", "wallets", { address: MAIN, name: "Main" });
});
afterEach(() => {
  vi.useRealTimers();
});

/** The vault of the recorded wallet, with this much in it, at a dollar. */
function vault(qty: string) {
  const [deposit, ...coins] = morpho.data;
  const attributes = { ...deposit?.attributes, quantity: { numeric: qty }, value: Number(qty) };
  return { data: [{ ...deposit, attributes }, ...coins] };
}
/** The recorded history: its first page, and the next one, empty. */
const HISTORY = [recorded, { data: [], links: {} }];

async function syncAfter(after: number, answers: Parameters<typeof zerionAnswers>[0]) {
  vi.setSystemTime(Date.now() + after);
  // The trades are loaded up to an hour ago: in their first load no history is looked through.
  const syncedTo = Date.now() - HOUR;
  await loaded({ trades: syncedTo });
  zerionAnswers(answers);
  expect(await sync()).toBe(200);
}
const listed = async () => Transfers.parse(await (await api("GET", "transfers")).json());
async function income() {
  // The period ends before now, and a snapshot is never of this very moment.
  vi.setSystemTime(Date.now() + 1);
  const { stables } = Stables.parse(await (await api("GET", "stables?period=1M")).json());
  return stables?.deposits.map((one) => [one.protocol, one.qty, one.income?.usd]);
}
const transactionsAsked = () =>
  askedOfZerion().flatMap(({ url }) => (url.includes("/transactions/") ? new URL(url) : []));

it("a transfer found in the wallet's history is no income, and a person may leave it out", async () => {
  await syncAfter(HOUR, { [main]: vault("1000") });
  // The recorded deposit of 1000 USDC on the 16th, and 1 of interest.
  await syncAfter(9 * DAY, { [main]: vault("2001"), [`${main}/transactions`]: HISTORY });

  const [found] = (await listed()).transfers;
  expect(await listed()).toEqual({
    transfers: [
      {
        id: found?.id,
        account: "Main",
        protocol: "Morpho",
        asset: "USDC",
        direction: "in",
        qty: "1000",
        paidIn: "USDC",
        at: Date.UTC(2026, 11, 16, 15),
        url: DEPOSIT_TX,
        counted: true,
      },
    ],
    unmatched: [],
  });
  expect(await income()).toEqual([["Morpho", "2001", "1"]]);

  expect((await api("PUT", `transfers/${found?.id}/counted`, { counted: false })).status).toBe(204);
  expect(await income()).toEqual([["Morpho", "2001", "1001"]]);
  // It would be found again.
  expect((await api("DELETE", `transfers/${found?.id}`)).status).toBe(404);

  // Found again, it is neither twice in the list nor counted.
  await syncAfter(HOUR, { [main]: vault("2001"), [`${main}/transactions`]: HISTORY });
  expect((await listed()).transfers).toMatchObject([{ id: found?.id, counted: false }]);
});

it("the history is asked from the connection, then from a day back, page after page", async () => {
  await syncAfter(HOUR, { [main]: vault("1000"), [`${main}/transactions`]: HISTORY });
  const [first, next] = transactionsAsked();
  expect(Object.fromEntries(first?.searchParams ?? [])).toEqual({
    "filter[chain_ids]": expect.stringContaining("ethereum,base"),
    "filter[asset_types]": "fungible",
    "filter[trash]": "only_non_trash",
    "filter[min_mined_at]": String(CONNECTED),
    "filter[max_mined_at]": String(CONNECTED + HOUR),
    "page[size]": "100",
  });
  expect(next?.href).toBe(recorded.links.next);

  await syncAfter(HOUR, { [main]: vault("1000") });
  expect(transactionsAsked()[0]?.searchParams.get("filter[min_mined_at]")).toBe(
    String(CONNECTED + HOUR - DAY),
  );
});

it("what looks like a transfer of no deposit known is shown until it is dismissed", async () => {
  const [deposit] = recorded.data;
  const attributes = deposit?.attributes;
  // The coin went into a deposit, and nothing came back that is known.
  const paidOnly = {
    ...deposit,
    attributes: { ...attributes, transfers: attributes?.transfers.slice(1) },
  };
  const history = { [`${main}/transactions`]: { data: [paidOnly], links: {} } };
  // Up to a week from the connection, then up to now: the 16th is still read again.
  await syncAfter(9 * DAY, { [main]: vault("1000"), ...history });
  await syncAfter(HOUR, { [main]: vault("1000"), ...history });
  expect((await listed()).unmatched).toEqual([]);

  await syncAfter(DAY, { [main]: vault("1000"), ...history });
  const { transfers, unmatched } = await listed();
  expect(transfers).toEqual([]);
  expect(unmatched).toEqual([
    {
      id: unmatched[0]?.id,
      account: "Main",
      url: DEPOSIT_TX,
      at: Date.UTC(2026, 11, 16, 15),
    },
  ]);
  expect((await api("DELETE", `transfers/unmatched/${unmatched[0]?.id}`)).status).toBe(204);
  await syncAfter(HOUR, { [main]: vault("1000"), ...history });
  expect((await listed()).unmatched).toEqual([]);
});

it("a history Zerion does not give leaves the snapshot, is asked again, and the status says why", async () => {
  await syncAfter(HOUR, { [main]: vault("1000"), [`${main}/transactions`]: refused(500, "Oops") });
  const status = Status.parse(await (await api("GET", "status")).json());
  expect(status.sources.find(({ source }) => source === "zerion")?.error?.message).toBe(
    "Transaction history: Zerion answered HTTP 500",
  );
  // In the snapshot, too young for an income.
  expect(await income()).toEqual([["Morpho", "1000", undefined]]);

  await syncAfter(HOUR, { [main]: vault("1000") });
  expect(transactionsAsked()[0]?.searchParams.get("filter[min_mined_at]")).toBe(String(CONNECTED));
});

it("a deposit read before Zerion tells its share token is found by a later sync, not asked about", async () => {
  const [, ...coins] = morpho.data;
  await syncAfter(9 * DAY, { [main]: { data: coins }, [`${main}/transactions`]: HISTORY });
  await syncAfter(HOUR, { [main]: vault("1000"), [`${main}/transactions`]: HISTORY });
  // Out of the day that is read again.
  await syncAfter(DAY, { [main]: vault("1000") });
  expect(await listed()).toMatchObject({ transfers: [{ url: DEPOSIT_TX }], unmatched: [] });
});

it("a window with more than Zerion gives at once is asked for in a shorter one", async () => {
  const pages = [0, 1, 2, 3].map((page) => fullPage(main, page));
  await syncAfter(9 * DAY, { [main]: vault("1000"), [`${main}/transactions`]: pages });
  await syncAfter(HOUR, { [main]: vault("1000") });
  const asked = transactionsAsked()[0]?.searchParams;
  expect([asked?.get("filter[min_mined_at]"), asked?.get("filter[max_mined_at]")]).toEqual([
    String(CONNECTED),
    String(CONNECTED + 3.5 * DAY),
  ]);
  expect((await listed()).transfers).toEqual([]);
});

it("what looks like a transfer is asked about at once when its wallet is not read any more", async () => {
  const [deposit] = recorded.data;
  const attributes = deposit?.attributes;
  const paidOnly = {
    ...deposit,
    attributes: { ...attributes, transfers: attributes?.transfers.slice(1) },
  };
  const history = { [`${main}/transactions`]: { data: [paidOnly], links: {} } };
  await syncAfter(HOUR, { [main]: vault("1000"), ...history });
  expect((await listed()).unmatched).toEqual([]);

  await api("DELETE", `wallets/evm:${main}`);
  expect((await listed()).unmatched).toMatchObject([{ url: DEPOSIT_TX }]);
});
