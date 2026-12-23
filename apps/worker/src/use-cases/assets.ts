import { assetCosts, periodCosts } from "@stackwatch/core/trades/cost";
import { holdings } from "@stackwatch/core/portfolio/holding";
import { pnlPeriod } from "@stackwatch/core/charts/period";
import type { Account } from "@stackwatch/core/portfolio/allocation";
import { coinDetail, coinPnl } from "@stackwatch/core/portfolio/pnl";
import type { Snapshot } from "@stackwatch/core/portfolio/snapshot";
import type { Trade } from "@stackwatch/core/trades/trade";
import { isHistoryComplete } from "@stackwatch/core/trades/tradeHistory";

/** What these use cases need from storage; `db/snapshots.ts` and `db/trades.ts` provide it. */
export type HeldAssets = { latest(): Promise<Snapshot | null> };
export type TradedAssets = {
  /** Of one coin when it is named. */
  oldestFirst(asset?: string): Promise<Trade[]>;
  syncedTo(): Promise<number | null>;
};
/** Without times: the last 30 days. */
export type PnlQuery = {
  asset?: string | undefined;
  from?: number | undefined;
  to?: number | undefined;
};

export type AccountNames = { oldestFirst(): Promise<Account[]> };

export const assetUseCases = (
  snapshots: HeldAssets,
  trades: TradedAssets,
  accounts: AccountNames,
) => ({
  /** By the latest snapshot; nothing before the first one. */
  list: async (now: number) => {
    const [snapshot, all, syncedTo] = await Promise.all([
      snapshots.latest(),
      trades.oldestFirst(),
      trades.syncedTo(),
    ]);
    return {
      taken: snapshot && { at: snapshot.takenAt, status: snapshot.status },
      historyComplete: isHistoryComplete(syncedTo, now),
      assets: snapshot ? holdings(snapshot, assetCosts(all), syncedTo) : [],
    };
  },
  /** One coin by the latest snapshot and its own trades only; where it lies, the oldest account first. */
  coin: async (asset: string, now: number) => {
    const [snapshot, traded, syncedTo, places] = await Promise.all([
      snapshots.latest(),
      trades.oldestFirst(asset),
      trades.syncedTo(),
      accounts.oldestFirst(),
    ]);
    const { positions, ...detail } = coinDetail(asset, snapshot, traded, syncedTo);
    return {
      historyComplete: isHistoryComplete(syncedTo, now),
      ...detail,
      // Every position has its account: the database holds them together.
      positions: places.flatMap(({ id, name }) =>
        positions
          .filter(({ accountId }) => accountId === id)
          .map((one) => ({ ...one, account: { id, name } })),
      ),
    };
  },
  /**
   * Of the coins there are trades of: the average price and what is held are of now, the realized
   * PnL is also told for the period. Throws a `Refusal`.
   */
  pnl: async ({ asset, ...asked }: PnlQuery, now: number) => {
    const period = pnlPeriod(asked, now);
    const [snapshot, all, syncedTo] = await Promise.all([
      snapshots.latest(),
      trades.oldestFirst(),
      trades.syncedTo(),
    ]);
    const wanted = asset === undefined ? all : all.filter((trade) => trade.asset === asset);
    return {
      period,
      taken: snapshot && { at: snapshot.takenAt, status: snapshot.status },
      historyComplete: isHistoryComplete(syncedTo, now),
      coins: coinPnl(snapshot, periodCosts(wanted, period), syncedTo),
    };
  },
});
export type AssetUseCases = ReturnType<typeof assetUseCases>;
