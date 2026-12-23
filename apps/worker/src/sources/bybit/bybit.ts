import type { ImportedPayout } from "@stackwatch/core/deposits/payout";
import { SourceError } from "@stackwatch/core/sync/source";
import { type Fill, QUOTES } from "@stackwatch/core/trades/trade";
import type { TimeWindow } from "@stackwatch/core/trades/tradeHistory";
import { z } from "zod";
import type { Exchange, History, InterestFeed } from "../../use-cases/exchange.ts";
import { number, numberOrZero, time } from "./fields.ts";
import { signedApi } from "./http.ts";
import { Deposits, InternalDeposits, movesOf, Withdrawals } from "./moves.ts";
import {
  byusdtSince,
  earnSince,
  interestWindow,
  isRechecked,
  type MovesCursor,
  moveWindow,
  tradeWindow,
} from "./windows.ts";

const Executions = z.object({
  nextPageCursor: z.string().nullish(),
  list: z.array(
    z.object({
      execId: z.string().min(1),
      orderId: z.string().min(1),
      symbol: z.string(),
      side: z.enum(["Buy", "Sell"]),
      execQty: number,
      execPrice: number,
      execFee: numberOrZero,
      feeCurrency: z.string(),
      /** Taxes of the regional sites. */
      extraFees: z.unknown(),
      execTime: time,
    }),
  ),
});
type Execution = z.infer<typeof Executions>["list"][number];
/** Only these two: the answer also holds the key, its addresses and the user's ID. */
const ApiKey = z.object({
  /** 1: it only reads, whatever its permissions are. */
  readOnly: z.literal([0, 1]),
  /** For a key that has no end Bybit gives nothing or the year 1970. */
  expiredAt: z
    .literal("")
    .or(z.iso.datetime({ offset: true }))
    .nullish(),
});
const Unified = z.object({
  list: z.array(
    z.object({
      coin: z.array(
        z.object({
          coin: z.string().min(1),
          /** What is there less what is borrowed: Bybit's app shows the same. */
          equity: number,
          usdValue: numberOrZero,
        }),
      ),
    }),
  ),
});
const Funding = z.object({
  balance: z.array(z.object({ coin: z.string().min(1), walletBalance: number })).nullable(),
});
/** Of Earn. What is redeemed stays in the list with an amount of zero. */
const Staked = z.object({ list: z.array(z.object({ coin: z.string().min(1), amount: number })) });
/** The documentation also has a `Pending` and a `Fail`. */
const Yields = z.object({
  nextPageCursor: z.string().nullish(),
  list: z.array(
    z.object({
      id: z.string().min(1),
      coin: z.string().min(1),
      productId: z.string().nullish(),
      amount: numberOrZero,
      effectiveStakingAmount: numberOrZero,
      status: z.string(),
      createdAt: time,
    }),
  ),
});
/** The log of the Unified account, only the interest on BYUSDT asked for. */
const Interest = z.object({
  nextPageCursor: z.string().nullish(),
  list: z.array(
    z.object({
      id: z.string().min(1),
      currency: z.string().min(1),
      change: number,
      /** After the change. */
      cashBalance: number,
      transactionTime: time,
    }),
  ),
});
/** Of one coin: its chains, and its contract on each. */
const CoinInfo = z.object({
  rows: z.array(
    z.object({
      coin: z.string(),
      chains: z.array(z.object({ chain: z.string(), contractAddress: z.string() })),
    }),
  ),
});
type EarnCategory = "FlexibleSaving" | "OnChain";

/** The chains DefiLlama prices coins on, by Bybit's names. A new one is a line, its names checked in both. */
const CHAINS: Record<string, string> = { ETH: "ethereum", SOL: "solana" };

const FLEXIBLE = "Flexible Savings";
const ONCHAIN = "On-chain Earn";

/** The cursor of trades and interest: the time they are checked up to. */
const timeOf = (cursor: string | null) => (/^\d+$/.test(cursor ?? "") ? Number(cursor) : null);
/** The cursor of moves: `<checked up to>`, and `:<the oldest on its way>` when there is one. */
function movesCursor(cursor: string | null): MovesCursor | null {
  const [, syncedTo, pendingSince] = /^(\d+)(?::(\d+))?$/.exec(cursor ?? "") ?? [];
  return syncedTo === undefined
    ? null
    : {
        syncedTo: Number(syncedTo),
        pendingSince: pendingSince === undefined ? null : Number(pendingSince),
      };
}

/** A feed of interest: a window a step, and nothing once the day's is there. */
const interestOf =
  (
    since: (now: number) => number,
    read: (window: TimeWindow) => Promise<ImportedPayout[]>,
  ): InterestFeed["history"] =>
  async (cursor, now) => {
    const syncedTo = timeOf(cursor);
    const window = interestWindow(since(now), syncedTo, now);
    if (!window) return { rows: [], cursor: String(syncedTo), syncedTo, more: false };
    const rows = await read(window);
    return { rows, cursor: String(window.to), syncedTo: window.to, more: window.to < now };
  };

/** The account of Bybit whose key is in the environment; null when there is none. */
export function bybit(env: Partial<Env>): Exchange | null {
  const { BYBIT_API_BASE: base = "", BYBIT_API_KEY: key = "", BYBIT_API_SECRET: secret = "" } = env;
  // One of the two alone is a mistake: the status tells of it.
  if (!key && !secret) return null;
  const { get, pages } = signedApi({ base, key, secret });

  async function yields(category: EarnCategory, window: TimeWindow): Promise<ImportedPayout[]> {
    const rows = await pages("/v5/earn/yield", `category=${category}`, window, 100, Yields);
    return rows
      .filter(({ status }) => status === "Success")
      .map((row) => ({
        externalId: row.id,
        asset: row.coin,
        product: row.productId ?? null,
        qty: row.amount,
        principal: row.effectiveStakingAmount,
        at: row.createdAt,
      }));
  }

  async function interest(window: TimeWindow): Promise<ImportedPayout[]> {
    const query = "accountType=UNIFIED&currency=BYUSDT&type=BYUSDT_INTEREST";
    const rows = await pages("/v5/account/transaction-log", query, window, 50, Interest);
    return rows.map((row) => ({
      externalId: row.id,
      asset: row.currency,
      product: null,
      qty: row.change,
      principal: row.cashBalance.minus(row.change),
      at: row.transactionTime,
    }));
  }

  async function staked(category: EarnCategory, protocol: string) {
    const { list } = await get("/v5/earn/position", `category=${category}`, Staked);
    return list.map(({ coin, amount }) => ({ protocol, asset: coin, qty: amount }));
  }

  const trades: History<Fill> = async (cursor, now) => {
    const window = tradeWindow(timeOf(cursor), now);
    const found = await pages("/v5/execution/list", "category=spot", window, 100, Executions);
    return {
      rows: found.toReversed().flatMap((execution) => toFill(execution) ?? []),
      read: found.length,
      cursor: String(window.to),
      syncedTo: window.to,
      more: window.to < now,
    };
  };

  const moves: NonNullable<Exchange["moves"]> = async (cursor, now) => {
    const before = movesCursor(cursor);
    const window = moveWindow(before, now);
    const [deposits, internal, withdrawals] = await Promise.all([
      pages("/v5/asset/deposit/query-record", "", window, 50, Deposits, true),
      pages("/v5/asset/deposit/query-internal-record", "", window, 50, InternalDeposits, true),
      pages("/v5/asset/withdraw/query-record", "withdrawType=2", window, 50, Withdrawals, true),
    ]);
    const { moves: rows, skipped } = movesOf(window, deposits, internal, withdrawals);
    // What could not be read may be the one that was on its way: it is asked about again.
    const unread = skipped > 0 && before?.pendingSince ? [before.pendingSince] : [];
    const pending = [
      ...rows.filter(({ state }) => state === "pending").map(({ at }) => at),
      ...unread,
    ].filter((at) => isRechecked(at, now));
    return {
      rows,
      cursor: [window.to, ...(pending.length > 0 ? [Math.min(...pending)] : [])].join(":"),
      syncedTo: window.to,
      more: window.to < now,
      skipped,
    };
  };

  return {
    id: "bybit",
    name: "Bybit",
    trades,
    moves,
    interest: [
      {
        protocol: FLEXIBLE,
        earn: true,
        daily: true,
        history: interestOf(earnSince, (window) => yields("FlexibleSaving", window)),
      },
      {
        protocol: ONCHAIN,
        earn: true,
        daily: false,
        history: interestOf(earnSince, (window) => yields("OnChain", window)),
      },
      {
        // As `DEPOSIT_TOKENS` calls what BYUSDT is.
        protocol: "Easy Earn",
        earn: false,
        daily: true,
        history: interestOf(byusdtSince, interest),
      },
    ],
    earn: async () =>
      (await Promise.all([staked("FlexibleSaving", FLEXIBLE), staked("OnChain", ONCHAIN)])).flat(),
    balances: async () => {
      const [unified, funding] = await Promise.all([
        get("/v5/account/wallet-balance", "accountType=UNIFIED", Unified),
        get("/v5/asset/transfer/query-account-coins-balance", "accountType=FUND", Funding),
      ]);
      return [
        ...unified.list
          .flatMap((account) => account.coin)
          .map(({ coin, equity, usdValue }) => ({
            asset: coin,
            qty: equity,
            // The documentation does not say whether the value of a debt has a sign.
            valueUsd: equity.isNegative() ? usdValue.abs().negated() : usdValue,
          })),
        ...(funding.balance ?? []).map(({ coin, walletBalance }) => ({
          asset: coin,
          qty: walletBalance,
          valueUsd: null,
        })),
      ];
    },
    contracts: async (asset) => {
      const { rows } = await get("/v5/asset/coin/query-info", `coin=${asset}`, CoinInfo);
      // Only of the coin asked about, whatever else comes.
      return rows.flatMap(({ coin, chains }) =>
        coin === asset
          ? chains.flatMap(({ chain, contractAddress: contract }) =>
              CHAINS[chain] ? [{ chain: CHAINS[chain], contract }] : [],
            )
          : [],
      );
    },
    key: async () => {
      const { readOnly, expiredAt } = await get("/v5/user/query-api", "", ApiKey);
      return { readOnly: readOnly === 1, expiresAt: (expiredAt && Date.parse(expiredAt)) || null };
    },
  };
}

/** Null for what is not a coin for dollars: ETHBTC, USDCUSDT, BTCEUR. */
function toFill(execution: Execution): Fill | null {
  const quoteAsset = QUOTES.find((quote) => execution.symbol.endsWith(quote));
  if (!quoteAsset) return null;
  const asset = execution.symbol.slice(0, -quoteAsset.length);
  if (QUOTES.some((quote) => quote === asset)) return null;

  // Documented only for the websocket: a list of { feeCoin, fee }. Until a real answer is seen
  // an error is better than an average price that is wrong for good.
  if (!['""', "[]", '"[]"'].includes(JSON.stringify(execution.extraFees ?? "")))
    throw new SourceError("Bybit's trades have extra fees (a tax), which are not counted yet");

  const side = execution.side === "Buy" ? "buy" : "sell";
  // Bybit's rule when it does not say: a fee is in what the trade brought, a rebate in what it took.
  const feeInCoin = (side === "buy") !== execution.execFee.isNegative();
  return {
    externalId: execution.execId,
    orderId: execution.orderId,
    asset,
    side,
    qty: execution.execQty,
    priceUsd: execution.execPrice,
    quoteAsset,
    feeQty: execution.execFee,
    feeAsset: execution.feeCurrency || (feeInCoin ? asset : quoteAsset),
    at: execution.execTime,
  };
}
