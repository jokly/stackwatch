/** `db/syncs.ts` */
export type SyncLog = {
  succeeded(source: string, at: number): Promise<void>;
  failed(source: string, error: string, at: number): Promise<void>;
  /** Of what goes after the snapshot: an error that stands, of the snapshot, is not replaced. */
  failedToo(source: string, error: string, at: number): Promise<void>;
};

/** The source of the prices in the status: the market and what prices the coins off its spot. */
export const PRICES = "prices";
export const BROKE = "Something broke on the server";
