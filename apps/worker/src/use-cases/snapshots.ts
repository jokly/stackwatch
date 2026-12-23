import type { Snapshot } from "@stackwatch/core/portfolio/snapshot";
import { type SnapshotSums, sumsOf } from "@stackwatch/core/charts/sums";
import type { TradedAssets } from "./assets.ts";

/** What these use cases need from storage; `db/snapshots.ts` provides it. */
export type SnapshotStore = {
  latestTaken(): Promise<Pick<Snapshot, "takenAt" | "status"> | null>;
};
export type UncountedSnapshots = {
  /**
   * Oldest first: the first `limit` without their kinds, or without their PnL and taken up to
   * `upTo`, when the trades are loaded up to then.
   */
  uncounted(limit: number, upTo: number | null): Promise<{ id: number; snapshot: Snapshot }[]>;
  counted(counted: { id: number; sums: SnapshotSums }[]): Promise<void>;
};

/**
 * Of the snapshots a call counts. Measured in Node: 24 of them with 500 trades take 2.6 ms, with
 * 2000 trades about 4.5; most of it is the pass over the trades, which each call makes once.
 */
const COUNTED = 24;

export const snapshotUseCases = (
  snapshots: SnapshotStore & UncountedSnapshots,
  trades: Pick<TradedAssets, "oldestFirst" | "syncedTo">,
) => ({
  /** How fresh the numbers are. */
  latest: () => snapshots.latestTaken(),
  /**
   * Counts the sums of the charts of the snapshots that have none, oldest first, a part of them.
   * `more`: call again. The PnL of one after the trades loaded waits for them; its kinds do not.
   */
  count: async (): Promise<{ more: boolean }> => {
    const upTo = await trades.syncedTo();
    const found = await snapshots.uncounted(COUNTED, upTo);
    if (found.length === 0) return { more: false };
    const sums = sumsOf(
      found.map(({ snapshot }) => snapshot),
      await trades.oldestFirst(),
      upTo,
    );
    await snapshots.counted(
      found.flatMap(({ id }, i) => {
        const one = sums[i];
        return one ? [{ id, sums: one }] : [];
      }),
    );
    return { more: found.length === COUNTED };
  },
});
export type SnapshotUseCases = ReturnType<typeof snapshotUseCases>;
