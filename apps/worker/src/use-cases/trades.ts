import { assetCosts } from "@stackwatch/core/trades/cost";
import {
  checkRemovable,
  manualReward,
  manualTrade,
  type RewardEntry,
  type TradeEntry,
} from "@stackwatch/core/trades/manualTrade";
import type { Decimal } from "@stackwatch/core/common/decimal";
import { ordersOf, type StoredTrade } from "@stackwatch/core/trades/order";
import { period } from "@stackwatch/core/charts/period";
import type { Side, Trade } from "@stackwatch/core/trades/trade";
import { isHistoryComplete, type TimeWindow } from "@stackwatch/core/trades/tradeHistory";
import type { HeldAssets } from "./assets.ts";
import type { CoinUseCases } from "./coins.ts";

export type TradeFilter = { asset?: string | undefined; side?: Side | undefined };
/** An order's place in the list: several may have the same time. */
export type TradePlace = Pick<StoredTrade, "at" | "id">;
/** `before`: only the orders older than that one. `from`, `to`: the time of an order's last execution. */
export type TradePage = TradeFilter & {
  before?: TradePlace | undefined;
  from?: number | undefined;
  to?: number | undefined;
  /** A hundred, when nobody says. */
  limit?: number | undefined;
};

const PAGE = 100;

/** What these use cases need from storage; `db/trades.ts` provides it. */
export type TradeStore = {
  /** With Earn's interest in coins as rewards (`withInterest`); of one coin when it is named. */
  oldestFirst(asset?: string): Promise<Trade[]>;
  /** Every execution of the newest orders, as many orders as `limit`; newest first. */
  latest(page: TradePage & TimeWindow & { limit: number }): Promise<StoredTrade[]>;
  /** What the orders paid in fees, those of `latest` with the same filter. */
  feesUsd(filter: TradeFilter & TimeWindow): Promise<Decimal>;
  /** The coins there are trades of, from A. */
  assets(): Promise<string[]>;
  /** Up to when the histories of the exchanges are checked. */
  syncedTo(): Promise<number | null>;
  find(id: number): Promise<StoredTrade | null>;
  addManual(trade: Trade, now: number): Promise<void>;
  removeManual(id: number): Promise<void>;
};

export const tradeUseCases = (
  trades: TradeStore,
  coins: Pick<CoinUseCases, "listing">,
  held: HeldAssets,
) => ({
  /**
   * A page of orders, newest first; `next` is the `before` of the one after it. Throws a `Refusal`.
   */
  page: async ({ from = 0, to = Number.MAX_SAFE_INTEGER, limit = PAGE, ...filter }: TradePage) => {
    // One more than is shown: it tells whether there is a next page.
    const asked = { ...filter, ...period(from, to), limit: limit + 1 };
    const found = ordersOf(await trades.latest(asked));
    const shown = found.slice(0, limit);
    const last = shown.at(-1);
    return {
      trades: shown,
      next: last && found.length > limit ? { at: last.at, id: last.id } : null,
    };
  },
  /** What all the orders of the filter paid in fees, not only those of a page. Throws a `Refusal`. */
  fees: ({
    from = 0,
    to = Number.MAX_SAFE_INTEGER,
    ...filter
  }: Omit<TradePage, "before" | "limit">) => trades.feesUsd({ ...filter, ...period(from, to) }),
  /** Until then some trades are missing. */
  isComplete: async (now: number) => isHistoryComplete(await trades.syncedTo(), now),
  assets: () => trades.assets(),
  /** One no exchange brought, or a reward. Throws a `Refusal`. */
  add: async (entry: TradeEntry | RewardEntry, now: number): Promise<void> => {
    // A coin on a chain may have small letters (cbBTC): it is written down as the snapshot has it.
    const name = (await held.latest())?.positions.find(
      (position) => position.asset.toUpperCase() === entry.asset.toUpperCase(),
    )?.asset;
    const asset = name ?? entry.asset;
    if (entry.side === "reward") {
      const listing = name === undefined ? await coins.listing(asset) : "listed";
      await trades.addManual(manualReward({ ...entry, asset }, listing, now), now);
      return;
    }
    const { side } = entry;
    const bought = { asset, from: 0, to: Number.MAX_SAFE_INTEGER, limit: 1 };
    // What was bought or came as a reward can be sold also when Bybit does not trade the coin (any
    // more): so it is written off.
    const isOwned =
      side === "sell" &&
      (
        await Promise.all(
          (["buy", "reward"] as const).map((had) => trades.latest({ ...bought, side: had })),
        )
      ).some((found) => found.length > 0);
    // Bybit's spot names its coins in capitals.
    const listing = isOwned ? "listed" : await coins.listing(entry.asset);
    await trades.addManual(manualTrade({ ...entry, asset }, listing, now), now);
  },
  /** A manual one, written down by mistake. Throws a `Refusal`; false when there is no such trade. */
  remove: async (id: number): Promise<boolean> => {
    const trade = await trades.find(id);
    if (!trade) return false;
    checkRemovable(trade.source);
    await trades.removeManual(id);
    return true;
  },
  costs: async (now: number) => {
    const [all, syncedTo] = await Promise.all([trades.oldestFirst(), trades.syncedTo()]);
    return { historyComplete: isHistoryComplete(syncedTo, now), assets: assetCosts(all) };
  },
});
export type TradeUseCases = ReturnType<typeof tradeUseCases>;
