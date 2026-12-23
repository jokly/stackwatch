import { env } from "cloudflare:workers";
import { Moves } from "@stackwatch/contract/moves";
import { Status } from "@stackwatch/contract/status";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loaded } from "../../test/rows.ts";
import { api, sync } from "../../test/api.ts";
import deposits from "../../test/bybit/deposits.json";
import { askedFor, bybitAnswers } from "../../test/bybit/fake.ts";
import internal from "../../test/bybit/internalDeposits.json";
import withdrawals from "../../test/bybit/withdrawals.json";
import { askTool } from "../../test/mcp.ts";
import { accounts, histories } from "../db/schema.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16, 12);
const WALLET = "0x00000000000000000000000000000000000000aB";
const db = () => drizzle(env.DB);

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  // The trades are loaded: the moves come after them.
  await loaded({ trades: NOW - HOUR });
});
afterEach(() => {
  vi.useRealTimers();
});

/** A page of the recorded answer with these rows, and the empty one its cursor leads to. */
function answer<Row>(recorded: { result: { rows: Row[] } }, ...rows: Partial<Row>[]) {
  const [row] = recorded.result.rows;
  return [
    { ...recorded, result: { ...recorded.result, rows: rows.map((one) => ({ ...row, ...one })) } },
    { retCode: 0, result: { rows: [], nextPageCursor: "" } },
  ];
}
const caughtUp = () => loaded({ moves: NOW - HOUR });
const listed = async (query = "") => Moves.parse(await (await api("GET", `moves${query}`)).json());
const error = async () =>
  Status.parse(await (await api("GET", "status")).json()).sources[0]?.error?.message ?? null;
const asked = () => askedFor("deposits").map(({ url }) => new URL(url).searchParams);
const syncedTo = async () =>
  (await db().select().from(histories).where(eq(histories.history, "moves")))[0]?.syncedTo ?? null;

it("keeps every kind as Bybit tells it, and MCP lists the same", async () => {
  await caughtUp();
  await db()
    .insert(accounts)
    .values({
      id: `evm:${WALLET.toLowerCase()}`,
      type: "evm_wallet",
      name: "Main wallet",
      address: WALLET,
      createdAt: NOW - DAY,
    });
  bybitAnswers({
    deposits: answer(deposits, {
      id: "d1",
      coin: "ETH",
      chain: "ETH",
      amount: "0.5",
      successAt: String(NOW - 4 * HOUR),
    }),
    // Its time is in seconds.
    internalDeposits: answer(internal, { id: "i1", createdTime: String((NOW - 3 * HOUR) / 1000) }),
    withdrawals: answer(
      withdrawals,
      {
        withdrawId: "w1",
        coin: "ETH",
        chain: "BASE",
        amount: "0.2",
        withdrawFee: "0.0001",
        toAddress: WALLET.toLowerCase(),
        createTime: String(NOW - 2 * HOUR),
      },
      {
        withdrawId: "w2",
        chain: "internalAddressChain",
        toAddress: "123456",
        withdrawType: 1,
        status: "SecurityCheck",
        txID: "",
        createTime: String(NOW - HOUR),
      },
    ),
  });
  expect(await sync()).toBe(200);
  // A page shorter than 50 is the last, whatever cursor comes with it.
  expect(askedFor("withdrawals")).toHaveLength(1);

  const { moves, next, history } = await listed();
  expect(moves.map((move) => ({ ...move, id: undefined }))).toEqual([
    {
      exchange: "Bybit",
      kind: "withdrawal",
      direction: "out",
      state: "pending",
      at: NOW - HOUR,
      asset: "USDT",
      qty: "1.2345",
      feeQty: "1.2345",
      // Inside Bybit: the UID of the other user is not kept.
      chain: null,
      address: null,
      wallet: null,
      txId: null,
    },
    {
      exchange: "Bybit",
      kind: "withdrawal",
      direction: "out",
      state: "done",
      at: NOW - 2 * HOUR,
      asset: "ETH",
      qty: "0.2",
      feeQty: "0.0001",
      chain: "BASE",
      address: WALLET.toLowerCase(),
      wallet: "Main wallet",
      txId: "<txID>",
    },
    {
      exchange: "Bybit",
      kind: "internal",
      direction: "in",
      state: "done",
      at: NOW - 3 * HOUR,
      asset: "USDT",
      qty: "1.2345",
      feeQty: "0",
      chain: null,
      // Bybit tells the sender's email here.
      address: null,
      wallet: null,
      txId: null,
    },
    {
      exchange: "Bybit",
      kind: "deposit",
      direction: "in",
      state: "done",
      at: NOW - 4 * HOUR,
      asset: "ETH",
      qty: "0.5",
      feeQty: "0",
      chain: "ETH",
      address: null,
      wallet: null,
      txId: "<txID>",
    },
  ]);
  expect(next).toBeNull();
  expect(history).toEqual({ complete: true, syncedTo: NOW });

  const tool = await askTool("list_deposits_withdrawals", { asset: "ETH" });
  expect(tool).toEqual({
    historyComplete: true,
    moves: moves
      .filter(({ asset }) => asset === "ETH")
      .map((move) => ({ ...move, id: undefined, at: new Date(move.at).toISOString() })),
    next: null,
  });
  const first = await askTool("list_deposits_withdrawals", { limit: 1 });
  expect(first.moves.map(({ at }: { at: string }) => at)).toEqual(["2026-12-16T11:00:00.000Z"]);
  const second = await askTool("list_deposits_withdrawals", { limit: 1, before: first.next });
  expect(second.moves[0]).toMatchObject({ asset: "ETH", direction: "out" });
});

it("a move on its way is asked about again until it ends, and is kept once", async () => {
  await caughtUp();
  const withdrawal = { withdrawId: "w1", createTime: String(NOW - 10 * DAY) };
  bybitAnswers({ withdrawals: answer(withdrawals, { ...withdrawal, status: "Pending" }) });
  await sync();
  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ withdrawals: answer(withdrawals, { ...withdrawal, status: "success" }) });
  await sync();
  expect(new URL(askedFor("withdrawals")[0]?.url ?? "").searchParams.get("startTime")).toBe(
    String(NOW - 10 * DAY),
  );
  expect((await listed()).moves.map(({ state }) => state)).toEqual(["done"]);
});

it("a move on its way that could not be read once is asked about again", async () => {
  await caughtUp();
  const withdrawal = { withdrawId: "w1", createTime: String(NOW - 10 * DAY) };
  bybitAnswers({ withdrawals: answer(withdrawals, { ...withdrawal, status: "Pending" }) });
  await sync();
  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ withdrawals: answer(withdrawals, { ...withdrawal, amount: "" }) });
  await sync();
  vi.setSystemTime(NOW + 2 * HOUR);
  bybitAnswers({ withdrawals: answer(withdrawals, { ...withdrawal, status: "success" }) });
  await sync();
  expect(asked()[0]?.get("startTime")).toBe(String(NOW - 10 * DAY));
  expect((await listed()).moves.map(({ state }) => state)).toEqual(["done"]);
});

it("the first load starts in March 2018, two windows a sync, from where it stopped", async () => {
  bybitAnswers({});
  await sync();
  expect(asked().map((query) => query.get("startTime"))).toEqual([
    String(Date.UTC(2018, 2, 1)),
    String(Date.UTC(2018, 2, 30)),
  ]);
  expect(new URL(askedFor("withdrawals")[0]?.url ?? "").searchParams.get("withdrawType")).toBe("2");
  await sync();
  expect(asked()[2]?.get("startTime")).toBe(asked()[1]?.get("endTime"));
  expect((await listed()).history).toEqual({
    complete: false,
    syncedTo: Date.UTC(2018, 2, 1) + 4 * 29 * DAY,
  });
});

it("a deposit not credited yet waits as on its way, from the start of its window", async () => {
  await caughtUp();
  // One with no time yet, one with a time later than when it was made.
  const waiting = [
    { id: "d1", status: 1, successAt: "" },
    { id: "d2", status: 10011, successAt: String(NOW - HOUR) },
  ];
  bybitAnswers({ deposits: answer(deposits, ...waiting) });
  await sync();
  expect((await listed()).moves.map(({ state, at }) => [state, at])).toEqual([
    ["pending", NOW - 3 * DAY],
    ["pending", NOW - 3 * DAY],
  ]);

  // Credited five days later: the last three days alone would not have them any more.
  vi.setSystemTime(NOW + 5 * DAY);
  const credited = waiting.map((one, i) => ({ ...one, status: 3, successAt: String(NOW + i) }));
  bybitAnswers({ deposits: answer(deposits, ...credited) });
  await sync();
  expect(asked()[0]?.get("startTime")).toBe(String(NOW - 3 * DAY));
  expect((await listed()).moves.map(({ state, at }) => [state, at])).toEqual([
    ["done", NOW + 1],
    ["done", NOW],
  ]);
});

/** A deposit not credited yet, each time it is asked for. */
const waiting = () =>
  bybitAnswers({ deposits: answer(deposits, { id: "d1", status: 1, successAt: "" }) });

it("a deposit on its way keeps the time it was first given while its status stays", async () => {
  await caughtUp();
  waiting();
  await sync();
  // Past the days it is asked about, Bybit may still give it in a window that starts later.
  const later = NOW + 40 * DAY;
  vi.setSystemTime(later);
  await loaded({ trades: later - HOUR, moves: later - HOUR });
  waiting();
  await sync();
  expect(asked()[0]?.get("startTime")).toBe(String(later - 3 * DAY));
  expect((await listed()).moves.map(({ state, at }) => [state, at])).toEqual([
    ["pending", NOW - 3 * DAY],
  ]);
});

it("a record that cannot be read is left out, the rest is kept, and the status says so", async () => {
  await caughtUp();
  bybitAnswers({
    withdrawals: answer(
      withdrawals,
      { withdrawId: "w1", amount: "" },
      // A kind Bybit has not told of: kept, without what it says is the address.
      { withdrawId: "w2", withdrawType: 2, toAddress: "123456" },
    ),
  });
  await sync();
  expect((await listed()).moves.map(({ address }) => address)).toEqual([null]);
  expect(await error()).toBe(
    "Deposits and withdrawals: 1 of Bybit's records could not be read and are left out",
  );
  expect(await syncedTo()).toBe(NOW);
});

it("Bybit that asks to come later is an error after three hours of it, a refusal at once", async () => {
  await caughtUp();
  bybitAnswers({ withdrawals: { retCode: 10006, result: {} } });
  for (const hour of [0, 1, 2]) {
    vi.setSystemTime(NOW + hour * HOUR);
    await sync();
    expect(await error()).toBeNull();
  }
  vi.setSystemTime(NOW + 3 * HOUR);
  await sync();
  expect(await error()).toBe(
    "Deposits and withdrawals have not loaded for hours: Bybit put them off",
  );
  expect(await syncedTo()).toBe(NOW - HOUR);

  // A window loaded ends it.
  vi.setSystemTime(NOW + 4 * HOUR);
  bybitAnswers({});
  await sync();
  vi.setSystemTime(NOW + 5 * HOUR);
  bybitAnswers({ withdrawals: { retCode: 10006, result: {} } });
  await sync();
  expect(await error()).toBeNull();

  vi.setSystemTime(NOW + 6 * HOUR);
  bybitAnswers({ deposits: { retCode: 10005, result: {} } });
  await sync();
  expect(await error()).toBe(
    "Deposits and withdrawals: Bybit: the API key has no permission for this (10005)",
  );
});
