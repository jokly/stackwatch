import { drizzle } from "drizzle-orm/d1";
import { d1Accounts, d1Wallets } from "./db/accounts.ts";
import { d1Balances } from "./db/balances.ts";
import { d1Capital } from "./db/capital.ts";
import { d1Coins } from "./db/coins.ts";
import { d1Deposits } from "./db/deposits.ts";
import { d1Histories } from "./db/histories.ts";
import { d1Keys } from "./db/keys.ts";
import { d1Moves } from "./db/moves.ts";
import { d1Payouts } from "./db/payouts.ts";
import { d1PriceLinks } from "./db/prices.ts";
import { d1Snapshots } from "./db/snapshots.ts";
import { d1Syncs } from "./db/syncs.ts";
import { d1Trades } from "./db/trades.ts";
import { d1FoundTransfers, d1Transfers } from "./db/transfers.ts";
import { bybit } from "./sources/bybit/bybit.ts";
import { bybitMarket } from "./sources/bybit/market.ts";
import { defillama } from "./sources/defillama/defillama.ts";
import { ethereum } from "./sources/ethereum/ethereum.ts";
import { zerion } from "./sources/zerion/zerion.ts";
import { type AssetUseCases, assetUseCases } from "./use-cases/assets.ts";
import { type BalanceUseCases, balanceUseCases } from "./use-cases/balances.ts";
import { type CapitalUseCases, capitalUseCases } from "./use-cases/capital.ts";
import { coinUseCases } from "./use-cases/coins.ts";
import { accountsOf, type Exchange } from "./use-cases/exchange.ts";
import {
  historySyncedTo,
  type HistoryUseCases,
  historyUseCases,
  MOVES,
  TRADES,
} from "./use-cases/history.ts";
import { type MoveUseCases, moveUseCases } from "./use-cases/moves.ts";
import { type PortfolioUseCases, portfolioUseCases } from "./use-cases/portfolio.ts";
import { type PriceHistoryUseCases, priceHistoryUseCases } from "./use-cases/priceHistory.ts";
import { priceUseCases } from "./use-cases/prices.ts";
import { rateUseCases } from "./use-cases/rates.ts";
import { type SnapshotUseCases, snapshotUseCases } from "./use-cases/snapshots.ts";
import { type StableUseCases, stableUseCases } from "./use-cases/stables.ts";
import { type StatusUseCases, statusUseCases } from "./use-cases/status.ts";
import { type SyncUseCases, syncUseCases } from "./use-cases/sync.ts";
import { type TradeUseCases, tradeUseCases } from "./use-cases/trades.ts";
import { transferImport, type TransferUseCases, transferUseCases } from "./use-cases/transfers.ts";
import { type WalletUseCases, walletUseCases } from "./use-cases/wallets.ts";
import type { WalletSource } from "./use-cases/walletSource.ts";

/** What the service can do. Every way in (HTTP, MCP, cron) gets this and nothing below it. */
export type Services = {
  assets: AssetUseCases;
  balances: BalanceUseCases;
  capital: CapitalUseCases;
  history: HistoryUseCases;
  moves: MoveUseCases;
  portfolio: PortfolioUseCases;
  priceHistory: PriceHistoryUseCases;
  snapshots: SnapshotUseCases;
  stables: StableUseCases;
  status: StatusUseCases;
  sync: SyncUseCases;
  trades: TradeUseCases;
  transfers: TransferUseCases;
  wallets: WalletUseCases;
};

/** The exchanges with keys in the environment: each a line, in the order the interface has them. */
const connected = (env: Env): Exchange[] => [bybit(env)].filter((exchange) => exchange !== null);

/** The one place that joins the use cases with the database and the sources. */
export function services(
  env: Env,
  exchanges: Exchange[] = connected(env),
  walletSource: WalletSource = zerion(env),
): Services {
  const db = drizzle(env.DB);
  const keys = d1Keys(db);
  const syncs = d1Syncs(db);
  const snapshots = d1Snapshots(db);
  const balances = d1Balances(db);
  const accounts = d1Accounts(db);
  const payouts = d1Payouts(db);
  const transfers = d1Transfers(db);
  const deposits = d1Deposits(db);
  const coins = coinUseCases(d1Coins(db));
  const prices = bybitMarket(env.BYBIT_API_BASE);
  const tokens = defillama();
  const links = d1PriceLinks(db);
  const histories = d1Histories(db);
  const imported = d1Trades(db);
  const trades = { ...imported, syncedTo: historySyncedTo(histories, TRADES, exchanges) };
  const kept = d1Moves(db);
  const moves = moveUseCases(kept, historySyncedTo(histories, MOVES, exchanges));
  const known = d1Wallets(db);
  const wallets = walletUseCases(known, walletSource);
  return {
    assets: assetUseCases(snapshots, trades, accounts),
    balances: balanceUseCases(
      balances,
      coins,
      exchanges.flatMap(accountsOf).map(({ name }) => name),
    ),
    capital: capitalUseCases({
      store: d1Capital(db),
      snapshots,
      trades,
      deposits,
      payouts,
      transfers,
      accounts,
    }),
    history: historyUseCases({
      exchanges,
      prices,
      log: syncs,
      histories,
      trades: imported,
      payouts,
      moves: kept,
      keys,
    }),
    moves,
    portfolio: portfolioUseCases({ snapshots, accounts, trades, deposits, payouts, transfers }),
    priceHistory: priceHistoryUseCases({ market: prices, tokens, snapshots, links, trades }),
    snapshots: snapshotUseCases(snapshots, trades),
    stables: stableUseCases({ snapshots, history: deposits, payouts, transfers, accounts }),
    status: statusUseCases(exchanges, syncs, keys, known, walletSource, histories),
    sync: syncUseCases({
      exchanges,
      prices,
      snapshots,
      manual: balances,
      log: syncs,
      histories,
      coins,
      offSpot: priceUseCases(links, tokens),
      rates: rateUseCases(ethereum()),
      wallets,
      transfers: transferImport(walletSource, d1FoundTransfers(db), syncs),
    }),
    trades: tradeUseCases(trades, coins, snapshots),
    transfers: transferUseCases(transfers, payouts),
    wallets,
  };
}
