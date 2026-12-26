import { isStable } from "../assets/asset.ts";
import { type Decimal, sum } from "../common/decimal.ts";
import { joinedParts, type Position } from "../portfolio/position.ts";
import type { Snapshot } from "../portfolio/snapshot.ts";

/** A coin in a protocol, of one account. */
export type DepositKey = { accountId: string; protocol: string; asset: string };

/**
 * Tokens that are a deposit themselves: a source gives them as any coin of a wallet, with no
 * protocol. `shareOf`: the quantity stays and the price grows, it was paid for with this coin.
 */
const DEPOSIT_TOKENS: Record<string, { protocol: string; shareOf: string | null }> = {
  BYUSDT: { protocol: "Easy Earn", shareOf: null },
  sUSDS: { protocol: "Sky", shareOf: "USDS" },
};

/** Whether the deposit grows in price, not in quantity. */
export const isShare = (asset: string): boolean => paidIn(asset) !== asset;
/** The coin that is put in and taken out: for sUSDS it is USDS. */
export const paidIn = (asset: string): string => DEPOSIT_TOKENS[asset]?.shareOf ?? asset;

/** A token that is this deposit by itself: its positions have no protocol. */
export const isToken = ({ asset, protocol }: Pick<DepositKey, "asset" | "protocol">): boolean =>
  DEPOSIT_TOKENS[asset]?.protocol === protocol;

/** The deposit a position is of; null for a debt and for what earns nothing. */
export function depositOf({
  accountId,
  asset,
  type,
  protocol,
}: Pick<Position, "accountId" | "asset" | "type" | "protocol">): DepositKey | null {
  if (type === "deposit") return { accountId, protocol: protocol ?? "Deposit", asset };
  const token = type === "wallet" ? DEPOSIT_TOKENS[asset] : undefined;
  return token ? { accountId, protocol: token.protocol, asset } : null;
}

/** As a person reads it: `USDT in Flexible Savings`. */
export const depositName = ({ asset, protocol }: DepositKey): string => `${asset} in ${protocol}`;

export const isSameDeposit = (a: DepositKey, b: DepositKey): boolean =>
  a.accountId === b.accountId && a.protocol === b.protocol && a.asset === b.asset;

/** Each deposit once, where it is first. */
export const distinctDeposits = (deposits: DepositKey[]): DepositKey[] =>
  deposits
    .filter((one, i) => deposits.findIndex((two) => isSameDeposit(one, two)) === i)
    .map(({ accountId, protocol, asset }) => ({ accountId, protocol, asset }));

/** How much of a deposit there is. Null, as the value, when nobody tells the price. */
export type HeldDeposit = DepositKey &
  Pick<Position, "qty" | "priceUsd" | "valueUsd" | "stale" | "parts">;

const counted = new WeakMap<Position[], HeldDeposit[]>();

/**
 * The deposits of dollars, each once: a coin may be in a protocol on several networks. Counted once
 * for a snapshot: every deposit of it asks, and CPU is short.
 */
export function stableDeposits({ positions }: Pick<Snapshot, "positions">): HeldDeposit[] {
  const known = counted.get(positions) ?? depositsIn(positions);
  counted.set(positions, known);
  return known;
}

function depositsIn(positions: Position[]): HeldDeposit[] {
  const found = positions.flatMap((position) => {
    const key = isStable(position.asset) ? depositOf(position) : null;
    return key ? [{ ...key, position }] : [];
  });
  return distinctDeposits(found).map((key) => {
    const parts = found.filter((one) => isSameDeposit(one, key)).map(({ position }) => position);
    const qty = sum(parts.map((part) => part.qty));
    const values = parts.flatMap((part) => part.valueUsd ?? []);
    const valueUsd = values.length === parts.length ? sum(values) : null;
    return {
      ...key,
      qty,
      valueUsd,
      priceUsd: valueUsd && !qty.isZero() ? valueUsd.div(qty) : null,
      stale: parts.some((part) => part.stale),
      // Without those of one position the rest would not add up.
      parts: parts.every((part) => part.parts)
        ? joinedParts(parts.flatMap((part) => part.parts ?? []))
        : null,
    };
  });
}

/** The dollars of a snapshot, in deposits and in all. What nobody tells the price of is in neither. */
export function stableTotals({
  positions,
}: Pick<Snapshot, "positions">): Record<"totalUsd" | "depositsUsd" | "idleUsd", Decimal> {
  const stables = positions.filter(({ asset }) => isStable(asset));
  const totalUsd = valueOf(stables);
  const depositsUsd = valueOf(stables.filter((position) => depositOf(position) !== null));
  // What is owed is taken off what lies idle: the two add up to the total.
  return { totalUsd, depositsUsd, idleUsd: totalUsd.minus(depositsUsd) };
}

const valueOf = (positions: Position[]) => sum(positions.flatMap(({ valueUsd }) => valueUsd ?? []));
