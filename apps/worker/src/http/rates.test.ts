import { env } from "cloudflare:workers";
import { Capital } from "@stackwatch/contract/capital";
import { Portfolio } from "@stackwatch/contract/portfolio";
import { StableIncome, Stables } from "@stackwatch/contract/stables";
import { Status } from "@stackwatch/contract/status";
import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { api, sync } from "../../test/api.ts";
import { askedFor, bybitAnswers, rateOf } from "../../test/bybit/fake.ts";
import { askTool } from "../../test/mcp.ts";
import { loaded } from "../../test/rows.ts";
import { zerionAnswers } from "../../test/zerion/fake.ts";
import recorded from "../../test/zerion/positions.json";
import { snapshotPositions, snapshots } from "../db/schema.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16, 12);
const WALLET = `0x${"7".repeat(40)}`;

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  await loaded({ trades: NOW - HOUR });
  await api("POST", "wallets", { address: WALLET, name: "Main" });
});
afterEach(() => {
  vi.useRealTimers();
});

const isShare = ({ attributes }: (typeof recorded.data)[number]) =>
  attributes.fungible_info.symbol === "sUSDS";
/** 100 sUSDS and nothing else, worth this on the market. Null: nobody tells the price. */
const held = (value: number | null) => ({
  data: recorded.data.filter(isShare).map((one) => ({
    ...one,
    attributes: {
      ...one.attributes,
      quantity: { numeric: "100" },
      price: value && value / 100,
      value,
    },
  })),
});

/** The latest snapshot: its status and total, then the value and the rate of its sUSDS. */
async function latest() {
  const db = drizzle(env.DB);
  const [snapshot] = await db.select().from(snapshots).orderBy(desc(snapshots.id)).limit(1);
  const [share] = await db
    .select()
    .from(snapshotPositions)
    .where(eq(snapshotPositions.snapshotId, snapshot?.id ?? 0));
  return [
    snapshot?.status,
    snapshot?.totalUsd.toFixed(),
    share?.valueUsd?.toFixed(),
    share?.rate?.toFixed() ?? null,
  ];
}
const read = async (path: string): Promise<unknown> => (await api("GET", path)).json();
const pricesError = async () =>
  Status.parse(await read("status")).sources.find(({ source }) => source === "prices")?.error
    ?.message ?? null;
const record = async (at: number) => {
  const from = at - (at % DAY);
  const day = new Date(at).toISOString().slice(0, 10);
  const entry = { day, from, to: from + DAY, amounts: [] };
  expect((await api("POST", "capital/records", entry)).status).toBe(204);
};

it("the income of sUSDS is by the rate of its contract everywhere, its value by the market", async () => {
  bybitAnswers({ ethereum: [rateOf("1.12"), rateOf("1.13")] });
  zerionAnswers({ [WALLET]: [held(112.5), held(112)] });
  await sync();
  await record(NOW);
  expect(await latest()).toEqual(["ok", "112.5", "112.5", "1.12"]);

  vi.setSystemTime(NOW + 7 * DAY);
  await sync();
  await record(NOW + 7 * DAY);
  // A snapshot is within a period that ends after it.
  vi.setSystemTime(NOW + 7 * DAY + 1);
  // The market fell by half a dollar.
  expect(await latest()).toEqual(["ok", "112", "112", "1.13"]);
  expect(await pricesError()).toBeNull();

  // 100 × (1.13 − 1.12).
  const { stables } = Stables.parse(await read("stables?period=1M"));
  expect(stables).toMatchObject({ totalUsd: "112", income: { usd: "1" } });
  const { income } = StableIncome.parse(await read("stables/income?period=1M"));
  expect(income?.bars.map(({ usd }) => usd).filter((usd) => Number(usd) !== 0)).toEqual(["1"]);
  const { portfolio } = Portfolio.parse(await read("portfolio"));
  expect(portfolio?.earned["7d"]?.usd).toBe("1");
  expect(Capital.parse(await read("capital")).records[0]?.change?.stablesUsd).toBe("1");
  expect(await askTool("get_pnl")).toMatchObject({ stables: { income: { usd: "1" } } });
  expect(await askTool("get_portfolio_summary")).toMatchObject({
    portfolio: { earned: { "7d": { usd: "1" } } },
  });

  // One request a snapshot.
  expect(askedFor("ethereum")).toHaveLength(2);
});

it("without a good answer the rate is the one before, the snapshot whole and the error told", async () => {
  bybitAnswers({
    ethereum: [
      rateOf("1.12"),
      { status: 429, text: "" },
      { jsonrpc: "2.0", id: 1, error: { code: -32000, message: "execution reverted" } },
      { ...rateOf("1"), result: "0x" },
      rateOf("0"),
    ],
  });
  zerionAnswers({ [WALLET]: held(112.5) });
  await sync();
  const NODE = "The Ethereum node eth.drpc.org";
  const BEFORE = "the income of sUSDS is counted by the rate of the snapshot before";
  for (const [i, what] of [
    "answered HTTP 429",
    "told no rate",
    "told no rate",
    "told a rate of zero",
  ].entries()) {
    vi.setSystemTime(NOW + (i + 1) * HOUR);
    await sync();
    expect(await latest()).toEqual(["ok", "112.5", "112.5", "1.12"]);
    expect(await pricesError()).toBe(`${NODE} ${what}: ${BEFORE}`);
  }
});

it("with no rate before it stays without one, and the error says so", async () => {
  bybitAnswers({ ethereum: { status: 503, text: "" } });
  zerionAnswers({ [WALLET]: held(112.5) });
  await sync();
  expect(await latest()).toEqual(["ok", "112.5", "112.5", null]);
  expect(await pricesError()).toBe(
    "The Ethereum node eth.drpc.org answered HTTP 503: the income of sUSDS is counted by its market price",
  );
});

it("a rate more than 5% off the market price is refused, and a right one after it is taken", async () => {
  bybitAnswers({ ethereum: ["1.2", "1.12", "1.06", "1.07"].map(rateOf) });
  zerionAnswers({ [WALLET]: held(112) });
  const OFF = "The rate of sUSDS is more than 5% off its market price";
  const COUNTED = "the income of sUSDS is counted by";
  for (const [i, [rate, error]] of [
    // The very first one: there is none before to take.
    [null, `${OFF}: ${COUNTED} its market price`],
    ["1.12", null],
    ["1.12", `${OFF}: ${COUNTED} the rate of the snapshot before`],
    ["1.07", null],
  ].entries()) {
    vi.setSystemTime(NOW + i * HOUR);
    await sync();
    expect(await latest()).toEqual(["ok", "112", "112", rate]);
    expect(await pricesError()).toBe(error);
  }
});

it("with no market price to compare with, the rate is taken as told", async () => {
  bybitAnswers({ ethereum: rateOf("1.12") });
  zerionAnswers({ [WALLET]: held(null) });
  await sync();
  expect((await latest()).at(-1)).toBe("1.12");
  expect(await pricesError()).toBeNull();
});

it("without a share in the wallet the node is not asked", async () => {
  bybitAnswers({});
  zerionAnswers({ [WALLET]: { data: recorded.data.filter((one) => !isShare(one)) } });
  await sync();
  expect((await latest())[0]).toBe("ok");
  expect(askedFor("ethereum")).toEqual([]);
});
