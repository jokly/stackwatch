import type { InterestFeed } from "@stackwatch/core/deposits/payout";
import { type DepositKey, depositOf } from "@stackwatch/core/deposits/deposit";
import type { Position } from "@stackwatch/core/portfolio/position";
import type { Chain } from "@stackwatch/core/assets/chain";
import { checkTransfer, type Transfer } from "@stackwatch/core/deposits/transfer";
import type { Wallet } from "@stackwatch/core/wallets/wallet";
import {
  canShrink,
  type FoundTransfer,
  type HistoryCursor,
  isSettled,
  nextSpan,
  type Receipt,
  transfersOf,
  transferWindow,
  type Unmatched,
} from "@stackwatch/core/wallets/walletTransfer";
import { attemptOf } from "./attempt.ts";
import type { SyncLog } from "./log.ts";
import type { WalletSource } from "./walletSource.ts";

/** A transfer as a person sees it in the list. */
export type ListedTransfer = Transfer & {
  id: number;
  account: string;
  /** Null for a person's own record. */
  found: { chain: Chain; hash: string } | null;
  counted: boolean;
};

/** What these use cases need from storage; `db/transfers.ts` provides it. */
export type TransferStore = {
  /** The ones the income is counted with. */
  list(): Promise<Transfer[]>;
  /**
   * Every one, newest first; and what looks like one, but is not known, which is not dismissed,
   * with how far the history of its wallet is looked through.
   */
  shown(): Promise<{
    transfers: ListedTransfer[];
    unmatched: (Unmatched & {
      id: number;
      account: string;
      syncedTo: number | null;
      /** Its wallet is disconnected: its history is not read any more. */
      archived: boolean;
    })[];
  }>;
  /** In what forms an account has ever held an asset, without debts. */
  held(
    of: Pick<DepositKey, "accountId" | "asset">,
  ): Promise<Pick<Position, "accountId" | "asset" | "type" | "protocol">[]>;
  add(transfer: Transfer): Promise<void>;
  /** A person's own record only. False when there is no such one. */
  remove(id: number): Promise<boolean>;
  /** A found one only: null counts it again. False when there is no such one. */
  ignore(id: number, at: number | null): Promise<boolean>;
  /** False when there is no such transaction. */
  dismiss(id: number, at: number): Promise<boolean>;
};

/** `db/payouts.ts` */
export type KnownFeeds = { feeds(): Promise<InterestFeed[]> };

/** Money put into the deposits and taken out: without them it would pass for income. */
export const transferUseCases = (transfers: TransferStore, interest: KnownFeeds) => ({
  list: async () => {
    const { transfers: listed, unmatched } = await transfers.shown();
    return {
      transfers: listed,
      unmatched: unmatched.filter(
        ({ at, syncedTo, archived }) => archived || isSettled(at, syncedTo),
      ),
    };
  },
  /** Throws a `Refusal`. */
  add: async (transfer: Transfer, now: number): Promise<void> => {
    const [held, feeds] = await Promise.all([transfers.held(transfer), interest.feeds()]);
    const known = held.flatMap((one) => depositOf(one) ?? []);
    checkTransfer(transfer, known, feeds, now);
    await transfers.add(transfer);
  },
  /** False when there is no such transfer of a person's own. */
  remove: (id: number): Promise<boolean> => transfers.remove(id),
  /** False when there is no such found transfer. */
  count: (id: number, counted: boolean, now: number): Promise<boolean> =>
    transfers.ignore(id, counted ? null : now),
  /** False when there is no such transaction. */
  dismiss: (id: number, now: number): Promise<boolean> => transfers.dismiss(id, now),
});
export type TransferUseCases = ReturnType<typeof transferUseCases>;

/** How the sync read the wallets: which answered, the share tokens of their deposits, what failed. */
export type WalletHistory = {
  asked: number;
  failed: Failure[];
  answered: string[];
  receipts: Receipt[];
};
type Failure = { name: string; message: string };
type Cursor = Pick<HistoryCursor, "syncedTo" | "span"> & { askedAt: number };
/** `db/transfers.ts` */
export type FoundTransfers = {
  /** The connected wallets, the one asked about longest ago first. */
  wallets(): Promise<(Wallet & HistoryCursor)[]>;
  receipts(): Promise<Receipt[]>;
  /** For good: the first one known stays, also when the deposit is gone. */
  keep(receipts: Receipt[]): Promise<void>;
  /** Adds what is new and moves the cursor, all or none. */
  add(
    accountId: string,
    found: { transfers: FoundTransfer[]; unmatched: Unmatched[] },
    cursor: Cursor,
  ): Promise<void>;
};

/** A sync looks through so many: each is a request or more, and a call has 50. */
const MOST_WALLETS = 3;
const NOTHING = { transfers: [], unmatched: [] };

/** What a wallet put into its deposits and took out, from its history. */
export const transferImport = (source: WalletSource, found: FoundTransfers, log: SyncLog) => {
  /**
   * Of the wallets that answered, those asked about longest ago. One that fails waits for its turn
   * again, behind the others. A window with too much in it is asked for in a shorter one next time.
   */
  async function lookThrough({ answered }: WalletHistory, now: number) {
    if (answered.length === 0 || !source.transactions) return [];
    const [wallets, receipts] = await Promise.all([found.wallets(), found.receipts()]);
    const failed: Failure[] = [];
    const asked = wallets.filter(({ accountId }) => answered.includes(accountId));
    for (const wallet of asked.slice(0, MOST_WALLETS)) {
      const { accountId, address, name, span } = wallet;
      const window = transferWindow(wallet, now);
      const cursor = { syncedTo: wallet.syncedTo, span, askedAt: now };
      // Kept there too: rows the database does not take are the failure of this wallet.
      const { data: read, error } = await attemptOf(source.id, async () => {
        const transactions = await source.transactions?.(address, window);
        if (!transactions) return false;
        await found.add(accountId, transfersOf(accountId, transactions, receipts), {
          ...cursor,
          syncedTo: window.to,
          span: nextSpan(span, true),
        });
        return true;
      });
      if (read) continue;
      const said = error?.message ?? (canShrink(span) ? null : TOO_MANY);
      if (said) failed.push({ name, message: `Transaction history: ${said}` });
      await found.add(accountId, NOTHING, {
        ...cursor,
        span: error ? span : nextSpan(span, false),
      });
    }
    return failed;
  }

  return {
    /**
     * Looks through the history of the wallets, and tells the status how they were read: once, or a success would hide what failed after it in the same sync.
     */
    import: async (history: WalletHistory, now: number): Promise<void> => {
      if (history.asked === 0) return;
      const { data, error } = await attemptOf(source.id, async () => {
        // Each time: a deposit may be gone before its history is looked through.
        if (history.receipts.length > 0) await found.keep(history.receipts);
        return lookThrough(history, now);
      });
      const failed = [...history.failed, ...(data ?? [])];
      const said = error?.message ?? (failed.length > 0 ? failureOf(failed, history.asked) : null);
      await (said ? log.failed(source.id, said, now) : log.succeeded(source.id, now));
    },
  };
};
export type TransferImport = ReturnType<typeof transferImport>;

const TOO_MANY = "more transactions in a few minutes than it gives at once";

/** Once, when it is the same for every wallet: then it is not about one of them. */
function failureOf(failed: Failure[], asked: number): string {
  const [message, ...others] = new Set(failed.map((one) => one.message));
  return message !== undefined && others.length === 0 && failed.length === asked
    ? message
    : failed.map((one) => `${one.name}: ${one.message}`).join(". ");
}
