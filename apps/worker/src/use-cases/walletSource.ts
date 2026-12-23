import type { TimeWindow } from "@stackwatch/core/trades/tradeHistory";
import type { HeldToken } from "@stackwatch/core/wallets/wallet";
import type { WalletTransaction } from "@stackwatch/core/wallets/walletTransfer";

/**
 * Where the wallets are read from: a folder of `sources`. Its methods throw a `SourceError`. The
 * names of protocols it gives are kept for good: a deposit is known by them.
 */
export type WalletSource = {
  /** The mark of its row in the status, for good: `zerion`. No exchange has it, nor is it `prices`. */
  id: string;
  /** As a person reads it: `Zerion`. */
  name: string;
  /**
   * What has to be set up before anything can be asked, for a person to read: until then no method
   * is called, and the status says this. Null: nothing.
   */
  missing: string | null;
  /**
   * All an address has: coins, deposits, loans and rewards. Of any number of wallets at once: the
   * source keeps its own pace.
   */
  tokens(address: string): Promise<HeldToken[]>;
  /**
   * Without it a person writes the transfers down. Null: there is more in the window than is asked
   * for at once; a shorter one may do.
   */
  transactions?(address: string, window: TimeWindow): Promise<WalletTransaction[] | null>;
};
