import { Refusal } from "@stackwatch/core/common/refusal";
import type { Reading } from "@stackwatch/core/portfolio/snapshot";
import { SourceError } from "@stackwatch/core/sync/source";
import {
  checkWallet,
  type Wallet,
  walletOf,
  walletPositions,
} from "@stackwatch/core/wallets/wallet";
import { receiptsOf } from "@stackwatch/core/wallets/walletTransfer";
import { attemptOf } from "./attempt.ts";
import type { WalletHistory } from "./transfers.ts";
import type { WalletSource } from "./walletSource.ts";

/** What these use cases need from storage; `db/accounts.ts` provides it. */
export type WalletStore = {
  /** The ones that are read, the oldest first. */
  connected(): Promise<Wallet[]>;
  /** A disconnected one is read again, under the new name. */
  connect(wallet: Wallet, now: number): Promise<void>;
  /** False when there is no such wallet. */
  disconnect(accountId: string, now: number): Promise<boolean>;
};

export const walletUseCases = (wallets: WalletStore, source: WalletSource) => ({
  list: async () => ({
    source: source.name,
    missing: source.missing,
    wallets: await wallets.connected(),
  }),
  /** Throws a `Refusal`. Its money comes with the next snapshot. */
  connect: async (address: string, name: string, now: number): Promise<void> => {
    if (source.missing) throw new Refusal(source.missing);
    const wallet = walletOf(address, name);
    checkWallet(wallet, await wallets.connected());
    await wallets.connect(wallet, now);
  },
  /** False when there is no such wallet. Its past snapshots stay. */
  disconnect: (accountId: string, now: number): Promise<boolean> =>
    wallets.disconnect(accountId, now),
  /**
   * What each wallet has now, for a snapshot. One that did not answer does not stop the others, nor
   * the snapshot: the reading says so. `history`: what the transfers are looked for by, and what the
   * status is told after them.
   */
  readings: async (): Promise<{ readings: Reading[]; history: WalletHistory }> => {
    const read = await Promise.all(
      (await wallets.connected()).map(async (wallet) => ({
        wallet,
        // With what is made of them: a token of no chain known is a bug of the source too.
        ...(await attemptOf(source.id, async () => {
          if (source.missing !== null) throw new SourceError(source.missing);
          const tokens = await source.tokens(wallet.address);
          return {
            positions: walletPositions(wallet.accountId, tokens),
            receipts: receiptsOf(wallet.accountId, tokens),
          };
        })),
      })),
    );
    return {
      readings: read.map(({ wallet: { accountId }, data }) => ({
        accountId,
        positions: data && data.positions,
        // Of a new wallet there is nothing to carry over, and the rest is still worth showing.
        optional: true,
      })),
      history: {
        asked: read.length,
        failed: read.flatMap(({ wallet, error }) =>
          error ? [{ name: wallet.name, message: error.message }] : [],
        ),
        answered: read.flatMap(({ wallet, data }) => (data ? wallet.accountId : [])),
        receipts: read.flatMap(({ data }) => data?.receipts ?? []),
      },
    };
  },
});
export type WalletUseCases = ReturnType<typeof walletUseCases>;
