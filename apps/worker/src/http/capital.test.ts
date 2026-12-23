import { env } from "cloudflare:workers";
import { Capital } from "@stackwatch/contract/capital";
import { Refused } from "@stackwatch/contract/input";
import { decimal } from "@stackwatch/core/common/decimal";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api } from "../../test/api.ts";
import { loaded, paid, type Row, taken, traded } from "../../test/rows.ts";
import {
  accounts,
  capitalAccounts,
  capitalRecords,
  payouts,
  trades,
  transfers,
} from "../db/schema.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The person is in Jakarta, 7 hours ahead: their day starts at 17:00 UTC. */
const AHEAD = 7 * HOUR;
const midnight = (day: string) => Date.parse(day) - AHEAD;
const times = (day: string) => ({ day, from: midnight(day), to: midnight(day) + DAY });
/** Five to ten in the evening there, so that it is the last snapshot of the day. */
const evening = (day: string) => midnight(day) + DAY - 2 * HOUR;

const db = () => drizzle(env.DB);
const nowIs = (time: number) => vi.useFakeTimers({ now: time, toFake: ["Date"] });

beforeEach(async () => {
  nowIs(midnight("2027-06-01"));
  await db()
    .insert(accounts)
    .values({ id: "evm:0x1", type: "evm_wallet", name: "Main", createdAt: 1 });
  await synced(midnight("2027-06-01"));
});
afterEach(() => {
  vi.useRealTimers();
});

const synced = (syncedTo: number) => loaded({ trades: syncedTo });

/** Into a protocol or out of it, in USDC. */
const moved = (protocol: string, day: string, direction: "in" | "out", qty: string) => ({
  accountId: "evm:0x1",
  protocol,
  asset: "USDC",
  direction,
  qty: decimal(qty),
  at: midnight(day),
});
const aave = (qty: string): Row => ["evm:0x1", "USDC", qty, qty, "Aave"];
const morpho = (qty: string): Row => ["evm:0x1", "USDC", qty, qty, "Morpho"];

const read = async () => Capital.parse(await (await api("GET", "capital")).json());
const account = (name: string) => api("POST", "capital/accounts", { name });
type Amounts = Record<number, string | null>;
const entry = (day: string, amounts: Amounts) => ({
  ...times(day),
  amounts: Object.entries(amounts).map(([id, usd]) => ({ accountId: Number(id), usd })),
});
const record = async (day: string, amounts: Amounts) =>
  expect((await api("POST", "capital/records", entry(day, amounts))).status).toBe(204);

/** Change, coins, stables and saved of the newest record. */
async function latest() {
  const change = (await read()).records[0]?.change;
  return change && [change.changeUsd, change.coinsUsd, change.stablesUsd, change.savedUsd];
}
const NO_DOUBTS = {
  before: null,
  tradesLoading: false,
  untold: [],
  unpriced: [],
  differing: [],
  notEntered: [],
  appeared: [],
  gone: [],
};

it("the market fell and the savings grew: each is told apart", async () => {
  await account("Bank");
  await traded(midnight("2026-12-01") + HOUR, "buy", "2", "3000");
  await taken(evening("2026-12-31"), [["bybit", "ETH", "2", "6400"]]);
  await record("2026-12-31", { 1: "1000" });
  // Half was sold at 2800, the other half fell to 2500; 500 of a salary came to the bank.
  await traded(midnight("2027-01-10") + HOUR, "sell", "1", "2800");
  await taken(evening("2027-01-31"), [
    ["bybit", "ETH", "1", "2500"],
    ["bybit", "USDT", "2800", "2800"],
  ]);
  await record("2027-01-31", { 1: "1500" });

  // PnL: 400 before; 1 × (2800 − 3000) + 1 × (2500 − 3000) = −700 after.
  expect(await latest()).toEqual(["-600", "-1100", "0", "500"]);
  const { records, total } = await read();
  expect(records.map(({ day, capitalUsd }) => [day, capitalUsd])).toEqual([
    ["2027-01-31", "6800"],
    ["2026-12-31", "7400"],
  ]);
  expect(records[0]?.change?.doubts).toEqual(NO_DOUBTS);
  expect(records[1]?.change).toBeNull();
  expect(total).toEqual({
    since: "2026-12-31",
    changeUsd: "-600",
    coinsUsd: "-1100",
    stablesUsd: "0",
    savedUsd: "500",
    savedMonthlyUsd: "500",
  });

  // The sale was at 2900: all of it is counted again.
  await db()
    .update(trades)
    .set({ priceUsd: decimal("2900") })
    .where(eq(trades.side, "sell"));
  expect(await latest()).toEqual(["-600", "-1000", "0", "400"]);
});

it("money that went from the exchange to the bank is not saved, what was spent is", async () => {
  await account("Bank");
  await taken(evening("2026-12-31"), [["bybit", "USDT", "5000", "5000"]]);
  await record("2026-12-31", { 1: "100" });
  await taken(evening("2027-01-31"), [["bybit", "USDT", "4000", "4000"]]);
  await record("2027-01-31", { 1: "1100" });
  expect(await latest()).toEqual(["0", "0", "0", "0"]);

  // 700 more was taken out to live on, and only 50 of it is left.
  await taken(evening("2027-02-28"), [["bybit", "USDT", "3300", "3300"]]);
  await record("2027-02-28", { 1: "1150" });
  expect(await latest()).toEqual(["-650", "0", "0", "-650"]);
});

it("the deposits bring income, and what was put into a protocol is not it", async () => {
  await account("Bank");
  await taken(evening("2026-12-31"), [
    ["evm:0x1", "USDC", "1000", "1000", "Aave"],
    ["bybit", "BYUSDT", "500", "500"],
  ]);
  await record("2026-12-31", { 1: "800" });
  // Opened in between: it earns from the first snapshot that has it.
  await taken(evening("2027-01-20"), [["evm:0x1", "USDC", "200", "200", "Morpho"]]);
  await taken(evening("2027-01-31"), [
    ["evm:0x1", "USDC", "1604", "1604", "Aave"],
    ["evm:0x1", "USDC", "201", "201", "Morpho"],
    ["bybit", "BYUSDT", "502", "502"],
  ]);
  await db()
    .insert(transfers)
    .values(moved("Aave", "2027-01-15", "in", "600"));
  await db()
    .insert(payouts)
    .values([
      // The first one was paid before the first record.
      paid("2026-12-30", "9"),
      paid("2027-01-01", "1.25"),
      paid("2027-01-31", "0.75"),
    ]);
  await loaded({ byusdt: midnight("2027-06-01") });
  await record("2027-01-31", { 1: "0" });

  // 1604 − 1000 − 600 = 4, 201 − 200 = 1, 2 of interest; 800 from the bank went into protocols.
  expect(await latest()).toEqual(["7", "0", "7", "0"]);
});

it("a deposit closed and opened again is counted from where it began this time", async () => {
  await taken(evening("2026-12-31"), []);
  await record("2026-12-31", {});
  await taken(evening("2027-01-10"), [morpho("100")]);
  await taken(evening("2027-01-31"), [["evm:0x1", "USDC", "101", "101"]]);
  await record("2027-01-31", {});
  await taken(evening("2027-02-10"), [morpho("200")]);
  await taken(evening("2027-02-28"), [morpho("202")]);
  await record("2027-02-28", {});
  await db()
    .insert(transfers)
    .values([
      moved("Morpho", "2027-01-10", "in", "100"),
      moved("Morpho", "2027-01-20", "out", "101"),
      moved("Morpho", "2027-02-10", "in", "200"),
    ]);
  const { records } = await read();
  expect(records.map(({ change }) => change?.stablesUsd)).toEqual(["2", "1", undefined]);
});

it("a wrong snapshot of the record before makes this one inexact too", async () => {
  await taken(evening("2026-12-31"), [aave("1000")]);
  await record("2026-12-31", {});
  await db()
    .insert(transfers)
    .values(moved("Aave", "2027-01-15", "in", "600"));
  // The wallet did not answer that day: what it had before was carried over.
  await taken(evening("2027-01-31"), [aave("1000")], "partial");
  await record("2027-01-31", {});
  await taken(evening("2027-02-28"), [aave("1604")]);
  await record("2027-02-28", {});
  await record("2027-03-31", {});
  // By the same snapshot as the one before: there is no crypto in this change.
  await record("2027-04-30", {});
  await taken(evening("2027-05-31"), [aave("1610")]);
  await record("2027-05-31", {});
  const { records } = await read();
  expect(records.map(({ change }) => change?.doubts.before)).toEqual([
    { day: "2027-04-30", takenAt: evening("2027-02-28"), partial: false, old: true },
    null,
    null,
    { day: "2027-01-31", takenAt: evening("2027-01-31"), partial: true, old: false },
    null,
    undefined,
  ]);
  expect(records[3]?.change?.stablesUsd).toBe("604");
});

it("interest that comes after the snapshot is in one of the records, not between them", async () => {
  for (const day of ["2026-12-31", "2027-01-31", "2027-02-28"]) {
    await taken(evening(day), [["bybit", "BYUSDT", "500", "500"]]);
    await record(day, {});
  }
  // The evening there is 15:00 UTC.
  const late = { ...paid("2027-01-31", "3"), at: Date.UTC(2027, 0, 31, 18) };
  await db()
    .insert(payouts)
    .values([late, paid("2027-02-01", "0.5")]);
  await loaded({ byusdt: midnight("2027-06-01") });
  const { records, total } = await read();
  expect(records.map(({ change }) => change?.stablesUsd)).toEqual(["0.5", "3", undefined]);
  expect(total?.stablesUsd).toBe("3.5");
});

it("a missed month is one longer step, and the average counts both", async () => {
  await account("Cash");
  for (const [day, cash] of [
    ["2026-12-31", "100"],
    ["2027-02-28", "700"],
    ["2027-03-31", "1000"],
  ] as const) {
    await taken(evening(day), [["bybit", "USDT", "50", "50"]]);
    await record(day, { 1: cash });
  }
  const { records, total } = await read();
  expect(records.map(({ change }) => change?.savedUsd)).toEqual(["300", "600", undefined]);
  expect(total).toMatchObject({ savedUsd: "900", savedMonthlyUsd: "300" });
});

it("takes the last snapshot of the day where the person is, not of the day of UTC", async () => {
  await taken(evening("2026-12-31"), [["bybit", "USDT", "10", "10"]]);
  // 00:30 of the 1st there, still the 31st in UTC.
  await taken(midnight("2027-01-01") + HOUR / 2, [["bybit", "USDT", "99", "99"]]);
  await record("2026-12-31", {});
  expect((await read()).records).toMatchObject([
    {
      capitalUsd: "10",
      snapshot: { takenAt: evening("2026-12-31"), partial: false, old: false },
    },
  ]);
});

it("a record of today stays with the snapshot it was made by", async () => {
  await account("Bank");
  const noon = midnight("2027-01-31") + 12 * HOUR;
  await taken(noon - HOUR, [["bybit", "USDT", "1000", "1000"]]);
  nowIs(noon);
  await record("2027-01-31", { 1: "0" });
  // In the evening the money went to the bank.
  await taken(evening("2027-01-31"), [["bybit", "USDT", "10", "10"]], "partial");
  nowIs(midnight("2027-02-03"));
  expect((await read()).records[0]).toMatchObject({ capitalUsd: "1000" });
  await api("PUT", "capital/records/1", entry("2027-01-31", { 1: "5" }));
  expect((await read()).records[0]).toMatchObject({ capitalUsd: "1005" });
  // Another day was meant: its last snapshot is three days old and not whole.
  await api("PUT", "capital/records/1", entry("2027-02-02", { 1: "5" }));
  expect((await read()).records[0]).toMatchObject({
    day: "2027-02-02",
    capitalUsd: "15",
    snapshot: { partial: true, old: true },
  });
});

it("refuses a day to come, one without a snapshot yet and one that has a record", async () => {
  await taken(evening("2026-12-31"), [["bybit", "USDT", "10", "10"]]);
  await record("2026-12-31", {});
  const refused = async (day: string) => {
    const response = await api("POST", "capital/records", entry(day, {}));
    expect(response.status).toBe(422);
    return Refused.parse(await response.json()).fields;
  };
  expect(await refused("2027-06-02")).toEqual({ day: "This day has not come yet" });
  expect(await refused("2026-12-30")).toEqual({
    day: "There was no snapshot of your crypto yet: choose a later day",
  });
  expect(await refused("2026-12-31")).toEqual({
    day: "There is a record of this day already: change that one",
  });
  // The midnights of another day.
  const wrong = { ...entry("2027-01-05", {}), day: "2027-01-09" };
  expect((await api("POST", "capital/records", wrong)).status).toBe(400);
});

/** Two records with an account that only the second one has. */
async function newAccount() {
  await taken(evening("2026-12-31"), [["bybit", "USDT", "10", "10"]]);
  await account("Bank");
  await record("2026-12-31", { 1: "100" });
  await account("PayPal");
  await taken(evening("2027-01-31"), [["bybit", "USDT", "10", "10"]]);
  await record("2027-01-31", { 1: "100", 2: "450" });
}

it("a new account looks saved until it is entered in the record before, be it a zero", async () => {
  await newAccount();
  const before = async () => (await read()).records[1]?.amounts;
  expect((await read()).records[0]?.change).toMatchObject({
    savedUsd: "450",
    doubts: { notEntered: [{ account: "PayPal", day: "2026-12-31", looks: "saved" }] },
  });
  expect(await before()).toEqual([
    { accountId: 1, name: "Bank", usd: "100" },
    { accountId: 2, name: "PayPal", usd: null },
  ]);

  // The bank is left out of the request: it stays.
  await api("PUT", "capital/records/1", entry("2026-12-31", { 2: "450" }));
  expect((await read()).records[0]?.change).toMatchObject({ savedUsd: "0", doubts: NO_DOUBTS });
  await api("PUT", "capital/records/1", entry("2026-12-31", { 2: "0" }));
  expect((await read()).records[0]?.change).toMatchObject({ savedUsd: "450", doubts: NO_DOUBTS });
  await api("PUT", "capital/records/1", entry("2026-12-31", { 2: null }));
  expect(await before()).toMatchObject([{ usd: "100" }, { usd: null }]);
});

it("a deleted account stays in the past and is in no new record", async () => {
  await newAccount();
  const past = (await read()).records.map(({ capitalUsd }) => capitalUsd);
  expect((await api("DELETE", "capital/accounts/2")).status).toBe(204);

  const { accounts: left, records } = await read();
  expect(left).toEqual([{ id: 1, name: "Bank" }]);
  expect(records.map(({ capitalUsd }) => capitalUsd)).toEqual(past);
  // It still looks saved there, so it can still be entered in the record before.
  expect(records.map(({ amounts }) => amounts.map(({ name }) => name))).toEqual([
    ["Bank", "PayPal"],
    ["Bank", "PayPal"],
  ]);
  const stale = await api("POST", "capital/records", entry("2027-02-28", { 1: "100", 2: "450" }));
  expect(stale.status).toBe(422);
  await record("2027-02-28", { 1: "100" });
  expect((await read()).records[0]).toMatchObject({
    amounts: [{ name: "Bank" }],
    change: { savedUsd: "-450", doubts: NO_DOUBTS },
  });

  // Two of one name in the past could not be told apart.
  const same = await api("PUT", "capital/accounts/1", { name: "PAYPAL" });
  expect(await same.json()).toMatchObject({
    fields: { name: expect.stringContaining("A deleted account has this name") },
  });
  await api("PUT", "capital/records/2", entry("2027-01-31", { 2: null }));
  expect((await api("PUT", "capital/accounts/1", { name: "PAYPAL" })).status).toBe(204);
  expect((await api("PUT", "capital/accounts/1", { name: "Bank" })).status).toBe(204);

  // Of the same name it is the same one.
  await account(" paypal ");
  expect((await read()).accounts).toEqual([
    { id: 1, name: "Bank" },
    { id: 2, name: "paypal" },
  ]);
});

it("an account that is in no record is deleted for good, a name is of one account", async () => {
  await account("Bank");
  await account("Cash");
  const same = await api("PUT", "capital/accounts/2", { name: "bank" });
  expect(await same.json()).toMatchObject({
    fields: { name: "There is an account with this name already" },
  });
  expect((await api("PUT", "capital/accounts/2", { name: "Wallet" })).status).toBe(204);
  expect((await read()).accounts).toMatchObject([{ name: "Bank" }, { name: "Wallet" }]);

  expect((await api("DELETE", "capital/accounts/2")).status).toBe(204);
  expect(await db().select().from(capitalAccounts)).toMatchObject([{ id: 1, name: "Bank" }]);
  expect((await api("DELETE", "capital/accounts/2")).status).toBe(404);
  expect((await api("PUT", "capital/accounts/2", { name: "Cash" })).status).toBe(404);
});

it("deletes a record, and the next one is counted from the one before it", async () => {
  await account("Bank");
  await taken(evening("2026-12-31"), [["bybit", "USDT", "10", "10"]]);
  await record("2026-12-31", { 1: "100" });
  await record("2027-01-31", { 1: "900" });
  await record("2027-02-28", { 1: "300" });
  expect((await api("DELETE", "capital/records/2")).status).toBe(204);
  expect(await latest()).toEqual(["200", "0", "0", "200"]);
  expect(await db().select().from(capitalRecords)).toHaveLength(2);
  expect((await api("DELETE", "capital/records/2")).status).toBe(404);
  expect((await api("PUT", "capital/records/2", entry("2027-03-01", {}))).status).toBe(404);
});

it("what is not known is null or named, never an exact number", async () => {
  await traded(midnight("2026-12-01") + HOUR, "buy", "2", "3000");
  await taken(evening("2026-12-31"), [
    ["bybit", "ETH", "2", "6000"],
    ["bybit", "BYUSDT", "500", "500"],
    ["bybit", "USDT", "70", "70"],
  ]);
  await record("2026-12-31", {});
  // Nobody tells the price of the one coin any more, and the interest is not loaded.
  await taken(evening("2027-01-31"), [
    ["bybit", "ETH", "2", null],
    ["bybit", "BYUSDT", "501", "501"],
    ["evm:0x1", "USDC", "40", "40"],
  ]);
  await record("2027-01-31", {});
  expect((await read()).records[0]?.change).toEqual({
    changeUsd: "-6029",
    coinsUsd: null,
    stablesUsd: null,
    savedUsd: null,
    doubts: {
      ...NO_DOUBTS,
      untold: ["BYUSDT in Easy Earn"],
      unpriced: ["ETH"],
      appeared: ["Main"],
    },
  });
  expect((await read()).total).toMatchObject({ savedUsd: null, savedMonthlyUsd: null });

  // Half of the coin is withdrawn, and the trades are loaded only up to the middle of the month.
  await taken(evening("2027-02-28"), [["bybit", "ETH", "1", "3000"]]);
  await record("2027-02-28", {});
  expect((await read()).records[0]?.change?.doubts).toMatchObject({
    differing: ["ETH"],
    gone: ["Main"],
    tradesLoading: false,
  });
  await synced(midnight("2027-02-14"));
  expect((await read()).records.map(({ change }) => change?.doubts.tradesLoading)).toEqual([
    true,
    false,
    undefined,
  ]);
});

it("a closed deposit with no interest loaded and a coin nobody prices are named", async () => {
  await taken(evening("2026-12-31"), [
    ["bybit", "BYUSDT", "500", "500"],
    ["evm:0x1", "USDC", "1000", "1000"],
    ["evm:0x1", "DUST", "1", null],
  ]);
  await record("2026-12-31", {});
  await taken(evening("2027-01-31"), [
    ["bybit", "USDT", "503", "503"],
    ["evm:0x1", "NEWCOIN", "7", null],
    ["evm:0x1", "DUST", "1", null],
  ]);
  await record("2027-01-31", {});
  expect((await read()).records[0]?.change).toMatchObject({
    savedUsd: null,
    doubts: { untold: ["BYUSDT in Easy Earn"], unpriced: ["NEWCOIN"] },
  });
});

it("with no records there are only the accounts, and nothing is counted", async () => {
  await account("Bank");
  expect(await read()).toEqual({ accounts: [{ id: 1, name: "Bank" }], records: [], total: null });
});
