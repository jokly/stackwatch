import {
  type ManualBalance,
  manualNeedPrices,
  manualReadings,
} from "@stackwatch/core/portfolio/manualBalance";
import {
  type Balance,
  type Deposit,
  depositPositions,
  depositsNeedPrices,
  needsPrices,
  positionsOf,
  type Prices,
  pricedBy,
} from "@stackwatch/core/portfolio/position";
import {
  exchangePrice,
  type IndexPrices,
  pricesOf,
  type Snapshot,
  takeSnapshot,
} from "@stackwatch/core/portfolio/snapshot";
import { SourceBlocked, type SourceError } from "@stackwatch/core/sync/source";
import { attempt, attemptOf } from "./attempt.ts";
import type { CoinUseCases } from "./coins.ts";
import { accountsOf, earnAccount, type Exchange } from "./exchange.ts";
import { connect, type HistoryStore } from "./history.ts";
import { BROKE, PRICES, type SyncLog } from "./log.ts";
import type { MarketSource, PriceUseCases } from "./prices.ts";
import type { RateUseCases } from "./rates.ts";
import type { TransferImport } from "./transfers.ts";
import type { WalletUseCases } from "./wallets.ts";

/** `db/snapshots.ts` */
export type SnapshotLog = {
  latest(): Promise<Snapshot | null>;
  add(snapshot: Snapshot & IndexPrices): Promise<void>;
};
/** `db/balances.ts` */
export type ManualBalances = { list(): Promise<ManualBalance[]> };
type Ports = {
  exchanges: Exchange[];
  prices: MarketSource;
  snapshots: SnapshotLog;
  manual: ManualBalances;
  log: SyncLog;
  histories: Pick<HistoryStore, "connect">;
  coins: Pick<CoinUseCases, "renew">;
  offSpot: PriceUseCases;
  rates: RateUseCases;
  wallets: Pick<WalletUseCases, "readings">;
  transfers: Pick<TransferImport, "import">;
};

export const syncUseCases = ({
  exchanges,
  prices: source,
  snapshots,
  manual,
  log,
  histories,
  coins,
  offSpot,
  rates,
  wallets,
  transfers,
}: Ports) => {
  const accountIds = exchanges.flatMap((exchange) => accountsOf(exchange).map(({ id }) => id));

  async function run(now: number, final: boolean): Promise<{ callAgain: boolean }> {
    for (const exchange of exchanges) await connect(histories, exchange, now);
    const read = await Promise.all(exchanges.map(readExchange));
    const market = once(() => source.market());
    const isBlocked = read.some(({ error }) => error instanceof SourceBlocked);
    const needed =
      read.some(
        ({ balances, deposits }) =>
          needsPrices(balances ?? []) || depositsNeedPrices(deposits ?? []),
      ) || manualNeedPrices(await manual.list());
    const asked = needed && (final || !isBlocked) ? await attempt(market) : null;
    const isRefused = asked?.error instanceof SourceBlocked;

    for (const { exchange, error } of read)
      if (error) await log.failed(exchange.id, error.message, now);
    if ((isBlocked || isRefused) && !final) {
      if (asked?.error) await log.failed(PRICES, asked.error.message, now);
      // Not further: a call that comes again would ask for the rest again.
      return { callAgain: true };
    }

    const priceUsd = asked?.error ? null : (asked?.data?.priceUsd ?? (() => null));
    const own = read.flatMap((one) => positionsIn(one, priceUsd));
    const { readings: onChains, history } = await wallets.readings();
    const previous = await snapshots.latest();
    // Only of the exchanges: a token of a wallet may have the same name and another price.
    const before = previous && {
      ...previous,
      positions: previous.positions.filter(({ accountId }) => accountIds.includes(accountId)),
    };
    const told = await offSpot.prices(unpricedIn(own), now, pricesOf(before));
    const readings = [
      ...own.map(({ accountId, positions, optional }) => ({
        accountId,
        optional,
        positions: positions && pricedBy(positions, told.prices),
        exchange: true,
      })),
      // Read again: what was written down while the exchanges answered is in the snapshot too.
      ...manualReadings(await manual.list(), priceUsd, previous),
      ...onChains,
    ];
    const snapshot = takeSnapshot(readings, previous, now);
    let error = asked?.error ?? told.error;
    if (snapshot) {
      const ids = exchanges.map(({ id }) => id);
      const indexPrice = async (asset: string) => {
        const held = exchangePrice(snapshot, ids, asset);
        if (held || isRefused) return held;
        // Never carried over, and the snapshot is whole without it: only a line of a chart is of it.
        const ticker = await attempt(market);
        error ??= ticker.error;
        return ticker.data?.priceUsd(asset) ?? null;
      };
      const [btcUsd, ethUsd] = [await indexPrice("BTC"), await indexPrice("ETH")];
      // The snapshot is whole without it too: only the income of a share is counted by it.
      const rated = await rates.rated(snapshot.positions, previous?.positions ?? []);
      error ??= rated.error;
      await snapshots.add({ ...snapshot, positions: rated.positions, btcUsd, ethUsd });
    }
    for (const one of read) if (!one.error) await log.succeeded(one.exchange.id, now);
    await (error ? log.failed(PRICES, error.message, now) : log.succeeded(PRICES, now));
    // After the snapshot, which nothing here takes away.
    await transfers.import(history, now);
    if (!isRefused) await coins.renew(market, now);
    return { callAgain: false };
  }

  return {
    /**
     * Takes a snapshot. A source that failed is in the status, not an error here, and its positions
     * are carried over.
     *
     * `callAgain`: a source refused the place this call runs in (`SourceBlocked`), and there is no
     * snapshot yet. On the `final` call there is one, whatever the source said.
     */
    run: async (now: number, { final }: { final: boolean }): Promise<{ callAgain: boolean }> => {
      try {
        return await run(now, final);
      } catch (error) {
        for (const id of [...exchanges.map((one) => one.id), PRICES])
          await log.failed(id, BROKE, now);
        throw error;
      }
    },
    /** How many exchanges have histories to load after the snapshot, a call for each. */
    exchanges: exchanges.length,
  };
};
export type SyncUseCases = ReturnType<typeof syncUseCases>;

/** Null: it did not come. `error`: a refusal by country first, which is worth a new call. */
type Read = {
  exchange: Exchange;
  balances: Balance[] | null;
  /** None of an exchange without Earn. */
  deposits: Deposit[] | null;
  error: SourceError | null;
};

/** One that failed does not stop the others. */
async function readExchange(exchange: Exchange): Promise<Read> {
  const balances = await attemptOf(exchange.id, () => exchange.balances());
  // What refused this call once will do it again.
  if (balances.error instanceof SourceBlocked)
    return { exchange, balances: null, deposits: null, error: balances.error };
  const earn = await attemptOf(exchange.id, async () => (await exchange.earn?.()) ?? []);
  return {
    exchange,
    balances: balances.data,
    deposits: earn.data,
    error: earn.error instanceof SourceBlocked ? earn.error : (balances.error ?? earn.error),
  };
}

/** The accounts of an exchange. Null `priceUsd`: the prices did not come, and what needs one is not read. */
function positionsIn({ exchange, balances, deposits }: Read, priceUsd: Prices | null) {
  const lookup = priceUsd ?? (() => null);
  const isLost = (needed: boolean) => needed && !priceUsd;
  const wallet = balances && !isLost(needsPrices(balances)) ? balances : null;
  const earn = deposits && !isLost(depositsNeedPrices(deposits)) ? deposits : null;
  const id = earnAccount(exchange);
  return [
    {
      exchange,
      accountId: exchange.id,
      positions: wallet && positionsOf(exchange.id, wallet, lookup),
    },
    // A key may have no right to see it, and the rest is still worth showing.
    ...(exchange.earn
      ? [
          {
            exchange,
            accountId: id,
            positions: earn && depositPositions(id, earn, lookup),
            optional: true,
          },
        ]
      : []),
  ];
}

/** The coins of the exchanges that the market has no price for, each once, with one that has it. */
function unpricedIn(accounts: ReturnType<typeof positionsIn>): Map<string, Exchange> {
  const coins = new Map<string, Exchange>();
  for (const { exchange, positions } of accounts)
    for (const { asset, priceUsd } of positions ?? [])
      // Better one that can tell of its contract.
      if (!priceUsd && !coins.get(asset)?.contracts) coins.set(asset, exchange);
  return coins;
}

function once<T>(ask: () => Promise<T>): () => Promise<T> {
  let answer: Promise<T> | undefined;
  return () => (answer ??= ask());
}
