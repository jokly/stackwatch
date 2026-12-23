import { ASSET_KINDS, type AssetKind, byKind } from "../portfolio/allocation.ts";
import type { Decimal } from "../common/decimal.ts";
import { ZERO } from "../common/decimal.ts";
import { momentsOf } from "../capital/earned.ts";
import type { TotalPnl } from "../portfolio/pnl.ts";
import type { Snapshot } from "../portfolio/snapshot.ts";
import type { Trade } from "../trades/trade.ts";

/** The total PnL of the coins at a snapshot, as "Overview" tells it now. All null: none was bought. */
export type PnlPoint = {
  totalUsd: Decimal | null;
  realizedUsd: Decimal | null;
  unrealizedUsd: Decimal | null;
};

/** The share of each kind in the total, as `byKind`: zero is none of it, null more owed than held. */
export type KindShares = Record<AssetKind, Decimal | null>;

/**
 * What the charts need of a snapshot, counted once and kept with it: to count it for a year of points
 * at each request would take more than a call has.
 */
/**
 * `pnl`: null while the trades are not loaded up to the snapshot. `unpriced`: the coins it is
 * without, as `TotalPnl` has them; null with it.
 */
export type SnapshotSums = {
  pnl: PnlPoint | null;
  kinds: KindShares;
  unpriced: string[] | null;
};

export const pnlPoint = (pnl: TotalPnl | null): PnlPoint => ({
  totalUsd: pnl?.totalUsd ?? null,
  realizedUsd: pnl?.realizedUsd ?? null,
  unrealizedUsd: pnl?.unrealizedUsd ?? null,
});

export function kindShares(snapshot: Snapshot): KindShares {
  const parts = byKind(snapshot);
  return Object.fromEntries(
    ASSET_KINDS.map((kind) => {
      const part = parts.find((one) => one.kind === kind);
      return [kind, part ? part.share : ZERO];
    }),
  ) as KindShares;
}

/**
 * Of snapshots oldest first, in one pass over all the trades. `tradesUpTo`: as in `holdings`; the
 * PnL of a snapshot after it is not known yet, its kinds are.
 */
export function sumsOf(
  snapshots: Snapshot[],
  trades: Trade[],
  tradesUpTo: number | null,
): SnapshotSums[] {
  return momentsOf(
    snapshots.map((snapshot) => ({ snapshot })),
    trades,
    tradesUpTo,
  ).map(({ snapshot, pnl, tradesLoaded }) => ({
    pnl: tradesLoaded ? pnlPoint(pnl) : null,
    kinds: kindShares(snapshot),
    unpriced: tradesLoaded ? (pnl?.unpriced ?? []) : null,
  }));
}
