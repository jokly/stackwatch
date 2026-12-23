import { type SourceSync, standingError } from "@stackwatch/core/sync/source";
import { isReplaced, keyTerm, type SourceKey } from "@stackwatch/core/sync/sourceKey";
import { isHistoryComplete } from "@stackwatch/core/trades/tradeHistory";
import type { Exchange } from "./exchange.ts";
import { type HistoryStore, TRADES } from "./history.ts";
import { PRICES } from "./log.ts";
import type { WalletSource } from "./walletSource.ts";

/** What these use cases need from storage; `db/syncs.ts` and `db/keys.ts` provide it. */
export type SyncStore = { list(): Promise<SourceSync[]> };
export type KnownKeys = { list(): Promise<SourceKey[]> };
/** `db/accounts.ts` */
export type ConnectedWallets = { connected(): Promise<unknown[]> };

export const statusUseCases = (
  exchanges: Exchange[],
  syncs: SyncStore,
  keys: KnownKeys,
  wallets: ConnectedWallets,
  walletSource: Pick<WalletSource, "id" | "name">,
  histories: Pick<HistoryStore, "syncedTo">,
) => ({
  /** Of what is connected now: an error of what is not any more would stand for ever. */
  sources: async (now: number) => {
    const traded = exchanges.filter(({ trades }) => trades).map(({ id }) => id);
    const [all, known, connected, loaded] = await Promise.all([
      syncs.list(),
      keys.list(),
      wallets.connected(),
      traded.length > 0 ? histories.syncedTo(TRADES, traded) : [],
    ]);
    const syncOf = (source: string, name: string) => {
      const sync = all.find((one) => one.source === source);
      return {
        source,
        name,
        lastOkAt: sync?.lastOkAt ?? null,
        error: sync ? standingError(sync) : null,
      };
    };
    const ofExchange = (exchange: Exchange) => {
      const sync = syncOf(exchange.id, exchange.name);
      const key = known.find(({ source }) => source === exchange.id);
      const syncedTo = loaded[traded.indexOf(exchange.id)] ?? null;
      return {
        ...sync,
        history: exchange.trades ? { complete: isHistoryComplete(syncedTo, now), syncedTo } : null,
        asksKey: exchange.key !== undefined,
        key:
          key && !isReplaced(key, sync.lastOkAt)
            ? { ...key, term: keyTerm(key.expiresAt, now) }
            : null,
      };
    };
    const without = { history: null, asksKey: false, key: null };
    return [
      ...exchanges.map(ofExchange),
      { ...syncOf(PRICES, "Prices"), ...without },
      ...(connected.length > 0
        ? [{ ...syncOf(walletSource.id, walletSource.name), ...without }]
        : []),
    ];
  },
});
export type StatusUseCases = ReturnType<typeof statusUseCases>;
