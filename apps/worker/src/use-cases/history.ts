import type { ImportedPayout, InterestFeed } from "@stackwatch/core/deposits/payout";
import type { Move } from "@stackwatch/core/moves/move";
import type { Account } from "@stackwatch/core/portfolio/allocation";
import { ZERO } from "@stackwatch/core/common/decimal";
import { SourceBlocked, SourceBusy, SourceError } from "@stackwatch/core/sync/source";
import type { SourceKey } from "@stackwatch/core/sync/sourceKey";
import { type Fill, feePrice, type ImportedTrade } from "@stackwatch/core/trades/trade";
import { loadedTo } from "@stackwatch/core/trades/tradeHistory";
import { attempt, bySource } from "./attempt.ts";
import { accountsOf, type Exchange, feedsOf, type History, type Page } from "./exchange.ts";
import { BROKE, type SyncLog } from "./log.ts";
import type { Market, MarketSource } from "./prices.ts";

/** How far a history got: written together with its rows, both or neither. */
export type Loaded = Pick<Page<unknown>, "cursor" | "syncedTo">;
/** `db/histories.ts` */
export type HistoryStore = {
  /** Adds the accounts of an exchange and its feeds of interest that are not there yet. */
  connect(
    exchange: string,
    accounts: Account[],
    feeds: Omit<InterestFeed, "syncedTo">[],
    now: number,
  ): Promise<void>;
  /** `busySince`: the exchange has asked to come later since then, and nothing has loaded. */
  list(
    exchange: string,
  ): Promise<{ history: string; cursor: string | null; busySince: number | null }[]>;
  /** Writes down that the exchange asked to come later; gives back since when it has. */
  busy(exchange: string, history: string, at: number): Promise<number>;
  /** Of each of the exchanges, in their order. */
  syncedTo(history: string, exchanges: string[]): Promise<(number | null)[]>;
};
/** `db/trades.ts` */
export type ImportedTrades = {
  add(exchange: string, trades: ImportedTrade[], loaded: Loaded): Promise<void>;
};
/** `db/payouts.ts` */
export type ImportedPayouts = {
  add(
    exchange: string,
    feed: Pick<InterestFeed, "accountId" | "protocol">,
    payouts: ImportedPayout[],
    loaded: Loaded,
  ): Promise<void>;
};
/** `db/moves.ts` */
export type ImportedMoves = {
  /** Adds the new ones and updates the state of the known ones. */
  add(exchange: string, moves: Move[], loaded: Loaded): Promise<void>;
};
/** `db/keys.ts` */
export type KeyStore = { put(key: SourceKey): Promise<void> };

type Ports = {
  exchanges: Exchange[];
  prices: MarketSource;
  log: Pick<SyncLog, "failedToo">;
  histories: HistoryStore;
  trades: ImportedTrades;
  payouts: ImportedPayouts;
  moves: ImportedMoves;
  keys: KeyStore;
};

/** The accounts and the feeds of an exchange are there before anything of them is written. */
export const connect = (
  histories: Pick<HistoryStore, "connect">,
  exchange: Exchange,
  now: number,
): Promise<void> => histories.connect(exchange.id, accountsOf(exchange), feedsOf(exchange), now);

export const TRADES = "trades";
export const MOVES = "moves";

/** What a call takes of a history: the free plan allows it 50 requests and 10 ms of CPU. */
type Most = { steps: number; rows?: number };
/** A hundred trades take about 5 ms. */
const MOST_TRADES: Most = { steps: 10, rows: 100 };
/** Of each feed: a step may be a request or two. */
const MOST_INTEREST: Most = { steps: 4 };
/** A step may be a few requests in a row, and an exchange puts off many of them. */
const MOST_MOVES: Most = { steps: 2 };

/** Three hourly syncs that an exchange put off are worth telling. */
const PUT_OFF = 3 * 3_600_000;

/** How far a history of the exchanges that have one is loaded in all: as `loadedTo`. */
export const historySyncedTo = (
  histories: Pick<HistoryStore, "syncedTo">,
  history: typeof TRADES | typeof MOVES,
  exchanges: Exchange[],
) => {
  const ids = exchanges.filter((exchange) => exchange[history]).map(({ id }) => id);
  return async (): Promise<number | null> =>
    ids.length === 0 ? loadedTo([]) : loadedTo(await histories.syncedTo(history, ids));
};

export const historyUseCases = ({
  exchanges,
  prices,
  log,
  histories,
  trades,
  payouts,
  moves,
  keys,
}: Ports) => {
  /**
   * The steps done before a failure stay done. `more`: there is more to ask for than a call takes. Gives
   * back the error to show: an exchange that asks to come later is one only after hours of it. Throws a
   * `SourceBlocked`.
   */
  async function load<Row>(
    { exchange, history, label, now, known }: Asked,
    next: History<Row>,
    most: Most,
    keep: (rows: Row[], loaded: Loaded) => Promise<void>,
  ): Promise<{ more: boolean; error: SourceError | null }> {
    const from = known.find((one) => one.history === history);
    let cursor = from?.cursor ?? null;
    let [more, read, skipped, steps] = [true, 0, 0, 0];
    try {
      while (more && steps < most.steps && read < (most.rows ?? Infinity)) {
        const at = cursor;
        const page = await bySource(exchange.id, () => next(at, now));
        // Nothing to ask for costs no write.
        if (page.cursor !== cursor || page.rows.length > 0 || from?.busySince)
          await keep(page.rows, page);
        ({ cursor, more } = page);
        read += page.read ?? page.rows.length;
        skipped += page.skipped ?? 0;
        steps += 1;
      }
    } catch (error) {
      if (!(error instanceof SourceError) || error instanceof SourceBlocked) throw error;
      // What fails at once has asked for little: there are requests left for the other histories.
      const isLong = more && steps > 0;
      if (!(error instanceof SourceBusy))
        // An error of trades or interest names them itself.
        return {
          more: isLong,
          error: history === MOVES ? new SourceError(`${label}: ${error.message}`) : error,
        };
      const since = await histories.busy(exchange.id, history, now);
      const put = `${label} have not loaded for hours: ${exchange.name} put them off`;
      return { more: isLong, error: now - since >= PUT_OFF ? new SourceError(put) : null };
    }
    const lost = `${label}: ${skipped} of ${exchange.name}'s records could not be read and are left out`;
    return { more, error: skipped > 0 ? new SourceError(lost) : null };
  }

  /**
   * It goes beside the histories and never breaks them: after a failure the last answer stays, with its
   * time.
   */
  async function checkKey(exchange: Exchange, now: number) {
    try {
      const key = await bySource(exchange.id, async () => exchange.key?.());
      if (key) await keys.put({ source: exchange.id, checkedAt: now, ...key });
    } catch (error) {
      const reason = error instanceof SourceError ? error.message : error;
      console.error("The check of the API key failed:", reason);
    }
  }

  const loadTrades = (of: Asked, next: History<Fill>) =>
    load(of, next, MOST_TRADES, async (fills, loaded) => {
      const priced: ImportedTrade[] = [];
      let market: Promise<Market> | undefined;
      for (const fill of fills) {
        // A third coin's price at the time of the trade is not known: today's is close enough. One the
        // market does not know would stop the history for good: a fee is a small part.
        const price =
          feePrice(fill) ?? (await (market ??= prices.market())).priceUsd(fill.feeAsset) ?? ZERO;
        priced.push({ ...fill, feeUsd: fill.feeQty.times(price) });
      }
      await trades.add(of.exchange.id, priced, loaded);
    });

  /** The errors, the one to show first. Throws a `SourceBlocked`. */
  async function loadAll(exchange: Exchange, now: number): Promise<SourceError[]> {
    const of = { exchange, now, known: await histories.list(exchange.id) };
    const errors: (SourceError | null)[] = [];
    if (exchange.trades) {
      const { more, error } = await loadTrades(
        { ...of, history: TRADES, label: "Trades" },
        exchange.trades,
      );
      errors.push(error);
      // The first load of them takes all the requests and the CPU a call has.
      if (more) return errors.filter((one) => one !== null);
    }
    const feeds = feedsOf(exchange);
    for (const [i, { protocol, history: next }] of (exchange.interest ?? []).entries()) {
      const feed = feeds[i];
      if (!feed) continue;
      const asked = { ...of, history: protocol, label: `Interest payments of ${protocol}` };
      const { more, error } = await load(asked, next, MOST_INTEREST, (paid, loaded) =>
        payouts.add(exchange.id, feed, paid, loaded),
      );
      errors.push(error);
      // Its first load takes the CPU of the others: 11 ms for three feeds of ten coins in Node, 5 for one.
      if (more) break;
    }
    if (exchange.moves) {
      const asked = { ...of, history: MOVES, label: "Deposits and withdrawals" };
      const { error } = await load(asked, exchange.moves, MOST_MOVES, (found, loaded) =>
        moves.add(exchange.id, found, loaded),
      );
      errors.push(error);
    }
    return errors.filter((one) => one !== null);
  }

  return {
    /**
     * Takes what is new in the histories of one of the exchanges, after its snapshot. A failure is in
     * the status; a success is not: the snapshot has told that the exchange answers. Null: there is no
     * such exchange.
     *
     * `callAgain`: it refused the place this call runs in (`SourceBlocked`), and what was done stays.
     */
    run: async (
      place: number,
      now: number,
      { final }: { final: boolean },
    ): Promise<{ callAgain: boolean } | null> => {
      const exchange = exchanges[place];
      if (!exchange) return null;
      try {
        await connect(histories, exchange, now);
        await checkKey(exchange, now);
        const { data: errors, error: blocked } = await attempt(() => loadAll(exchange, now));
        if (blocked && !final) return { callAgain: true };
        const failed = blocked ?? errors?.[0];
        if (failed) await log.failedToo(exchange.id, failed.message, now);
        return { callAgain: false };
      } catch (error) {
        await log.failedToo(exchange.id, BROKE, now);
        throw error;
      }
    },
  };
};
export type HistoryUseCases = ReturnType<typeof historyUseCases>;

/** `label`: what the history is called in an error. `known`: how far each of the exchange's got. */
type Asked = {
  exchange: Exchange;
  history: string;
  label: string;
  now: number;
  known: Awaited<ReturnType<HistoryStore["list"]>>;
};
