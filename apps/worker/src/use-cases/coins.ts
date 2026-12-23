import { isListOld, type Listing } from "@stackwatch/core/assets/coin";
import { SourceError } from "@stackwatch/core/sync/source";

/** `db/coins.ts` */
export type CoinStore = {
  has(asset: string): Promise<boolean>;
  /** Null: there is no list yet. */
  renewedAt(): Promise<number | null>;
  /** In place of the whole list. */
  replace(coins: string[], now: number): Promise<void>;
};

export const coinUseCases = (coins: CoinStore) => ({
  /** By the list in the database: what writes a record down does not ask Bybit. */
  listing: async (asset: string): Promise<Listing> => {
    if (await coins.has(asset)) return "listed";
    return (await coins.renewedAt()) === null ? "unknown" : "unlisted";
  },
  /**
   * Once a day, beside a sync, and never breaks it: without an answer the old list stays and the
   * next sync asks again.
   */
  renew: async (ask: () => Promise<{ coins(): string[] }>, now: number): Promise<void> => {
    try {
      if (!isListOld(await coins.renewedAt(), now)) return;
      const listed = (await ask()).coins();
      // An exchange without coins is an answer gone wrong.
      if (listed.length > 0) await coins.replace(listed, now);
    } catch (error) {
      const reason = error instanceof SourceError ? error.message : error;
      console.error("The list of coins did not come:", reason);
    }
  },
});
export type CoinUseCases = ReturnType<typeof coinUseCases>;
