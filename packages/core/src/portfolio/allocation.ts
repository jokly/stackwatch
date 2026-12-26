import { isStable } from "../assets/asset.ts";
import { type Decimal, decimal, sum, ZERO } from "../common/decimal.ts";
import { depositOf } from "../deposits/deposit.ts";
import type { Position } from "./position.ts";
import { shareOf, type Snapshot } from "./snapshot.ts";

/** A part of the portfolio. The parts add up to its total. */
export type Part = {
  /** Below zero for a debt. */
  valueUsd: Decimal;
  /** Of the total. */
  share: Decimal | null;
  /** Some of it is carried over from an earlier snapshot. */
  stale: boolean;
};
export type Account = { id: string; name: string };
export type AccountPart = Part & { account: Account; loan: boolean };

/** What is owed of an asset is taken off what is held of it, as in `holdings`. */
export const byAsset = (snapshot: Snapshot): (Part & { asset: string })[] =>
  [...Map.groupBy(snapshot.positions, ({ asset }) => asset)].flatMap(([asset, positions]) =>
    partOf(positions, snapshot).map((part) => ({ asset, ...part })),
  );

const SMALL = decimal("0.01");

/**
 * The assets under 1% of the total put into one part, `other`, when there is more than one. A debt
 * stays by itself, and so does everything when there are no shares.
 */
export function foldSmall<Asset extends Part>(
  parts: Asset[],
): { large: Asset[]; other: (Part & { count: number }) | null } {
  const isSmall = ({ share }: Part) => share !== null && share.gt(ZERO) && share.lt(SMALL);
  const small = parts.filter(isSmall);
  if (small.length < 2) return { large: parts, other: null };
  return {
    large: parts.filter((part) => !isSmall(part)),
    other: {
      count: small.length,
      valueUsd: sum(small.map(({ valueUsd }) => valueUsd)),
      share: sum(small.flatMap(({ share }) => share ?? [])),
      stale: small.some(({ stale }) => stale),
    },
  };
}

export const ASSET_KINDS = ["coins", "idle", "deposits", "debts"] as const;
/**
 * Dollars are `idle` or in `deposits`, the same deposits as on "Stables"; a coin in a protocol is one
 * of the `coins`. Unlike the idle dollars of "Stables", `idle` has no debt taken off it.
 */
export type AssetKind = (typeof ASSET_KINDS)[number];

function kindOf(position: Position): AssetKind {
  if (position.type === "loan") return "debts";
  if (!isStable(position.asset)) return "coins";
  return depositOf(position) ? "deposits" : "idle";
}

/** In the order of `ASSET_KINDS`. What is owed is a part of its own, not taken off the others. */
export const byKind = (snapshot: Snapshot): (Part & { kind: AssetKind })[] => {
  const grouped = Map.groupBy(snapshot.positions, kindOf);
  return ASSET_KINDS.flatMap((kind) =>
    partOf(grouped.get(kind) ?? [], snapshot).map((part) => ({ kind, ...part })),
  );
};

/** In the order of `accounts`. What an account owes is a part of its own. */
export const byAccount = (snapshot: Snapshot, accounts: Account[]): AccountPart[] =>
  accounts.flatMap((account) =>
    [false, true].flatMap((loan) =>
      partOf(
        snapshot.positions.filter(
          (position) => position.accountId === account.id && (position.type === "loan") === loan,
        ),
        snapshot,
      ).map((part) => ({ account, loan, ...part })),
    ),
  );

/** In the order of `accounts`, only those that have something. A debt is a position of its own. */
export const positionsByAccount = <One extends Account>(snapshot: Snapshot, accounts: One[]) =>
  accounts.flatMap((account) => {
    const positions = snapshot.positions
      .filter(({ accountId }) => accountId === account.id)
      .map((position) => ({
        ...position,
        share: position.valueUsd && shareOf(position.valueUsd, snapshot),
      }));
    return positions.length > 0 ? [{ account, positions }] : [];
  });

/** The assets that are, whole or in part, not in the total: nobody tells their price. */
export const unpricedAssets = (snapshot: Snapshot): string[] => [
  ...new Set(
    snapshot.positions.filter(({ valueUsd }) => valueUsd === null).map(({ asset }) => asset),
  ),
];

/** None of what has no value, or is worth nothing: there is no part to show. */
function partOf(positions: Position[], snapshot: Snapshot): Part[] {
  const valued = positions.filter(({ valueUsd }) => valueUsd !== null);
  const valueUsd = sum(valued.flatMap((position) => position.valueUsd ?? []));
  if (valueUsd.isZero()) return [];
  return [
    {
      valueUsd,
      share: shareOf(valueUsd, snapshot),
      stale: valued.some(({ stale }) => stale),
    },
  ];
}
