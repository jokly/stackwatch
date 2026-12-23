import { env, exports } from "cloudflare:workers";
import { Status } from "@stackwatch/contract/status";
import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { sync } from "../../test/api.ts";
import { loaded } from "../../test/rows.ts";
import coinInfo from "../../test/bybit/coinInfo.json";
import { askedFor, bybitAnswers } from "../../test/bybit/fake.ts";
import prices from "../../test/defillama/prices.json";
import { decimal } from "@stackwatch/core/common/decimal";
import { accounts, snapshotPositions, snapshots } from "../db/schema.ts";

const HOUR = 3_600_000;
// After the times of the recorded prices.
const NOW = Date.UTC(2026, 11, 18, 12);

beforeEach(async () => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  // The history of the trades is there: the contracts are asked for only then.
  await loaded({ trades: NOW - HOUR });
});
afterEach(() => {
  vi.useRealTimers();
});

/** The latest snapshot: its status and total, then asset, quantity, price, value of each. */
async function latest() {
  const db = drizzle(env.DB);
  const [snapshot] = await db.select().from(snapshots).orderBy(desc(snapshots.id)).limit(1);
  const rows = await db
    .select()
    .from(snapshotPositions)
    .where(eq(snapshotPositions.snapshotId, snapshot?.id ?? 0))
    .orderBy(snapshotPositions.asset);
  return [
    `${snapshot?.status} ${snapshot?.totalUsd.toFixed()}`,
    ...rows.map(({ asset, qty, priceUsd, valueUsd, stale }) =>
      [asset, qty.toFixed(), priceUsd?.toFixed() ?? "none", valueUsd?.toFixed() ?? "none"]
        .join(" ")
        .concat(stale ? " stale" : ""),
    ),
  ];
}
const pricesError = async () => {
  const answer = await exports.default.fetch("https://stackwatch.test/api/status");
  return Status.parse(await answer.json()).sources.find((s) => s.source === "prices")?.error
    ?.message;
};

/** Made-up quantities in Funding, which tells no values; Bybit's spot has none of these coins. */
const funding = (...coins: [string, string][]) => ({
  retCode: 0,
  result: { balance: coins.map(([coin, walletBalance]) => ({ coin, walletBalance })) },
});
const OFF_SPOT = funding(["BOGUS", "2000"], ["ECHOX", "100"], ["ELMAK", "300"], ["USDT", "10"]);
const CONTRACTS = [coinInfo.BOGUS, coinInfo.ECHOX, coinInfo.ELMAK];

it("prices the coins off Bybit's spot by their contracts, and one no market knows at zero", async () => {
  bybitAnswers({ funding: OFF_SPOT, coinInfo: CONTRACTS, defillama: prices });
  await sync();
  expect(await latest()).toEqual([
    // 2000 × 0.0001 + 300 × 0.0002 + 10.
    "ok 10.26",
    "BOGUS 2000 0.0001 0.2",
    "ECHOX 100 0 0",
    "ELMAK 300 0.0002 0.06",
    "USDT 10 1 10",
  ]);
  expect(askedFor("defillama").map(({ url }) => url)).toEqual([
    "https://coins.llama.fi/prices/current/ethereum:0xB0B0b0b0B0B0b0b0B0B0b0b0B0B0b0b0B0B0b0b0,ethereum:0xecececececececececececececececececececec,solana:ELMAK111111111111111111111111111111111111111",
  ]);

  // The contracts are kept: the next sync asks only for the prices.
  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ funding: OFF_SPOT, defillama: prices });
  await sync();
  expect(askedFor("coinInfo")).toEqual([]);
  expect(askedFor("defillama")).toHaveLength(1);
});

it("a contract on a chain DefiLlama does not know is passed over for the next", async () => {
  const [row] = coinInfo.ELMAK.result.rows;
  const chains = [{ chain: "TRX", contractAddress: "TXfake" }, ...(row?.chains ?? [])];
  bybitAnswers({
    funding: funding(["ELMAK", "300"]),
    coinInfo: { retCode: 0, result: { rows: [{ ...row, chains }] } },
    defillama: prices,
  });
  await sync();
  expect(await latest()).toEqual(["ok 0.06", "ELMAK 300 0.0002 0.06"]);
});

it("when DefiLlama does not answer, the prices before are carried over", async () => {
  bybitAnswers({ funding: OFF_SPOT, coinInfo: CONTRACTS, defillama: prices });
  await sync();

  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ funding: OFF_SPOT, defillama: { status: 429, text: "Too Many Requests" } });
  await sync();
  expect(await latest()).toEqual([
    "partial 10.26",
    "BOGUS 2000 0.0001 0.2 stale",
    "ECHOX 100 0 0 stale",
    "ELMAK 300 0.0002 0.06 stale",
    "USDT 10 1 10",
  ]);
  expect(await pricesError()).toBe(
    "DefiLlama answered HTTP 429: coins off Bybit's spot keep the prices of the snapshot before",
  );
});

it("a coin Bybit tells no contract of has no price, and is asked about again a day later", async () => {
  const gift = funding(["GIFT", "7"]);
  bybitAnswers({ funding: gift });
  await sync();
  expect(await latest()).toEqual(["ok 0", "GIFT 7 none none"]);
  expect(askedFor("coinInfo")).toHaveLength(1);
  expect(askedFor("defillama")).toEqual([]);

  vi.setSystemTime(NOW + 23 * HOUR);
  bybitAnswers({ funding: gift });
  await sync();
  expect(askedFor("coinInfo")).toEqual([]);

  vi.setSystemTime(NOW + 24 * HOUR);
  bybitAnswers({ funding: gift });
  await sync();
  expect(askedFor("coinInfo")).toHaveLength(1);
});

it("a coin that has no price before and none now leaves the snapshot partial", async () => {
  bybitAnswers({ funding: OFF_SPOT, coinInfo: CONTRACTS, defillama: { status: 502, text: "" } });
  await sync();
  expect(await latest()).toEqual([
    "partial 10",
    "BOGUS 2000 none none stale",
    "ECHOX 100 none none stale",
    "ELMAK 300 none none stale",
    "USDT 10 1 10",
  ]);
});

it("an answer that knows none of the coins asked of is a failure, not their end", async () => {
  bybitAnswers({ funding: OFF_SPOT, coinInfo: CONTRACTS, defillama: prices });
  await sync();

  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ funding: OFF_SPOT, defillama: { coins: {} } });
  await sync();
  expect(await latest()).toEqual([
    "partial 10.26",
    "BOGUS 2000 0.0001 0.2 stale",
    "ECHOX 100 0 0 stale",
    "ELMAK 300 0.0002 0.06 stale",
    "USDT 10 1 10",
  ]);
  expect(await pricesError()).toBe(
    "DefiLlama told no price of the coins off Bybit's spot: they keep the prices of the snapshot before",
  );
});

it("an answer that knows none of the coins, none of which had a price, prices them at zero", async () => {
  bybitAnswers({
    funding: funding(["ECHOX", "100"], ["USDT", "10"]),
    coinInfo: coinInfo.ECHOX,
    defillama: { coins: {} },
  });
  await sync();
  expect(await latest()).toEqual(["ok 10", "ECHOX 100 0 0", "USDT 10 1 10"]);

  // Its price of zero before is no price that went missing.
  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ funding: funding(["ECHOX", "100"], ["USDT", "10"]), defillama: { coins: {} } });
  await sync();
  expect(await latest()).toEqual(["ok 10", "ECHOX 100 0 0", "USDT 10 1 10"]);
});

it("an answer that knows none of the coins, one of which had a price, is a failure for all", async () => {
  bybitAnswers({
    funding: funding(["BOGUS", "2000"]),
    coinInfo: coinInfo.BOGUS,
    defillama: prices,
  });
  await sync();

  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({
    funding: funding(["BOGUS", "2000"], ["ECHOX", "100"]),
    coinInfo: coinInfo.ECHOX,
    defillama: { coins: {} },
  });
  await sync();
  expect(await latest()).toEqual([
    "partial 0.2",
    "BOGUS 2000 0.0001 0.2 stale",
    "ECHOX 100 none none stale",
  ]);
});

it("an entry that cannot be read carries over only its own coin's price", async () => {
  bybitAnswers({ funding: OFF_SPOT, coinInfo: CONTRACTS, defillama: prices });
  await sync();

  vi.setSystemTime(NOW + HOUR);
  const bogus = "ethereum:0xB0B0b0b0B0B0b0b0B0B0b0b0B0B0b0b0B0B0b0b0";
  const broken = { coins: { ...prices.coins, [bogus]: { symbol: "BOGUS", price: "soon" } } };
  bybitAnswers({ funding: OFF_SPOT, defillama: broken });
  await sync();
  expect(await latest()).toEqual([
    "partial 10.26",
    "BOGUS 2000 0.0001 0.2 stale",
    "ECHOX 100 0 0",
    "ELMAK 300 0.0002 0.06",
    "USDT 10 1 10",
  ]);
  expect(await pricesError()).toBe(
    `DefiLlama's answer has another shape for ${bogus}: its coin keeps the price of the snapshot before`,
  );
});

it("a price is carried over from Bybit's own positions, not a wallet's coin of that name", async () => {
  const db = drizzle(env.DB);
  const wallet = "evm:0x1111111111111111111111111111111111111111";
  // Disconnected: it is not read, and its snapshot is there.
  await db
    .insert(accounts)
    .values({ id: wallet, type: "evm_wallet", name: "", createdAt: 0, archivedAt: 1 });
  const [before] = await db
    .insert(snapshots)
    .values({ takenAt: NOW - HOUR, totalUsd: decimal("5"), status: "ok" })
    .returning();
  await db.insert(snapshotPositions).values({
    snapshotId: before?.id ?? 0,
    accountId: wallet,
    asset: "BOGUS",
    type: "wallet",
    protocol: null,
    qty: decimal("1"),
    priceUsd: decimal("5"),
    valueUsd: decimal("5"),
    stale: false,
  });

  bybitAnswers({
    funding: funding(["BOGUS", "2000"]),
    coinInfo: coinInfo.BOGUS,
    defillama: { status: 429, text: "" },
  });
  await sync();
  expect(await latest()).toEqual(["partial 0", "BOGUS 2000 none none stale"]);
});

it("the contracts of another coin in Bybit's answer are not taken", async () => {
  bybitAnswers({ funding: funding(["BOGUS", "2000"]), coinInfo: coinInfo.ECHOX });
  await sync();
  expect(await latest()).toEqual(["ok 0", "BOGUS 2000 none none"]);
  expect(askedFor("defillama")).toEqual([]);
});

it("a coin Bybit did not answer of, or was too busy, is asked again the next sync", async () => {
  const bogus = funding(["BOGUS", "2000"]);
  bybitAnswers({ funding: bogus, coinInfo: { status: 502, text: "<html>" } });
  await sync();
  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ funding: bogus, coinInfo: { retCode: 10006, result: {} } });
  await sync();
  expect(askedFor("coinInfo")).toHaveLength(1);

  vi.setSystemTime(NOW + 2 * HOUR);
  bybitAnswers({ funding: bogus, coinInfo: coinInfo.BOGUS, defillama: prices });
  await sync();
  expect(await latest()).toEqual(["ok 0.2", "BOGUS 2000 0.0001 0.2"]);
});

it("a coin whose answer cannot be read waits a day, and does not stop the others", async () => {
  bybitAnswers({ funding: OFF_SPOT, coinInfo: { retCode: 0, result: { rows: "none" } } });
  await sync();

  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({ funding: OFF_SPOT, coinInfo: [coinInfo.ECHOX, coinInfo.ELMAK] });
  await sync();
  expect(askedFor("coinInfo").map(({ url }) => new URL(url).searchParams.get("coin"))).toEqual([
    "ECHOX",
    "ELMAK",
  ]);
});

it("a coin Bybit refuses to tell of waits a day, and the status says why", async () => {
  bybitAnswers({ funding: OFF_SPOT, coinInfo: { retCode: 10005, result: {} } });
  await sync();
  expect(askedFor("coinInfo")).toHaveLength(1);
  expect(await pricesError()).toBe("Bybit: the API key has no permission for this (10005)");

  vi.setSystemTime(NOW + HOUR);
  bybitAnswers({
    funding: OFF_SPOT,
    coinInfo: [coinInfo.ECHOX, coinInfo.ELMAK],
    defillama: prices,
  });
  await sync();
  // BOGUS waits; the next two are asked.
  expect(askedFor("coinInfo")).toHaveLength(2);
  expect(await latest()).toContain("BOGUS 2000 none none");
});
