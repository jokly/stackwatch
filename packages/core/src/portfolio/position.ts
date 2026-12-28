import { type Decimal, decimal, sum } from "../common/decimal.ts";
import type { Chain } from "../assets/chain.ts";
import type { OtherPrices } from "../assets/price.ts";

/** `deposit`: put into a protocol or Earn. `reward`: earned in a protocol and not taken yet. */
export const POSITION_TYPES = ["wallet", "loan", "deposit", "reward"] as const;
export type PositionType = (typeof POSITION_TYPES)[number];

/** What a wallet has of a position on one chain, in one contract. */
export type PositionPart = {
  chain: Chain;
  /** Below zero for a loan: the parts add up to the position. */
  qty: Decimal;
  /** Null: the chain's own coin, which has none. Undefined: the source does not tell it. */
  contract?: string | null | undefined;
  /** The contract of the share token the wallet got for a deposit. */
  receipt: string | null;
  /** What that token calls itself, like the name of a vault: a stranger's text. */
  receiptName: string | null;
};

/** One part for each contract on each chain, the largest first. */
export const joinedParts = (parts: PositionPart[]): PositionPart[] =>
  [...Map.groupBy(parts, (one) => `${one.chain} ${one.contract} ${one.receipt}`).values()]
    .flatMap(([first, ...rest]) =>
      first ? { ...first, qty: sum([first, ...rest].map(({ qty }) => qty)) } : [],
    )
    .toSorted((a, b) => b.qty.abs().comparedTo(a.qty.abs()) ?? 0);

/** What an account has of an asset, or owes. */
export type Position = {
  accountId: string;
  asset: string;
  type: PositionType;
  /** Where it is: `Aave`. Null for what lies in the account itself. */
  protocol: string | null;
  /** Below zero for a loan, and so is the value: positions add up as they are. */
  qty: Decimal;
  /** Null when nobody tells it. Such a coin is shown, but it is in no total. */
  priceUsd: Decimal | null;
  valueUsd: Decimal | null;
  /**
   * How much of its coin a share is worth, as its contract says (`RateContract`): its income is
   * counted by this, its value never. Null for the rest, and when nobody has told it.
   */
  rate?: Decimal | null;
  /** It, or its price, is carried over from the snapshot before: the source did not answer. */
  stale: boolean;
  /**
   * Only of a wallet, the largest first. Null in the snapshots from before it was written down, and
   * left out where nobody needs it: only the latest snapshot is read with it.
   */
  parts?: PositionPart[] | null;
};

/** A coin in one of the account's wallets, as the source tells it. Below zero: a debt. */
export type Balance = {
  asset: string;
  qty: Decimal;
  /** Null where the source tells only the quantity. */
  valueUsd: Decimal | null;
};
/** A coin put into a protocol, of which the source tells only the quantity. */
export type Deposit = { protocol: string; asset: string; qty: Decimal };
/** Null for a coin that is not traded for dollars. */
export type Prices = (asset: string) => Decimal | null;

const ONE = decimal("1");
/** Sources cut a value after some digits: of a smaller one too few are left to tell a price. */
export const TELLS_PRICE = decimal("0.01");

/** Whether `positionsOf` will ask for a price: most are told by the balances themselves. */
export const needsPrices = (balances: Balance[]): boolean =>
  [...byAsset(balances)].some(([asset, parts]) => knownPrice(asset, parts) === null);

/**
 * The balances of one account, valued. A coin has one price, whatever wallet it is in, and one
 * position, unless one wallet has it and another owes it.
 */
export function positionsOf(accountId: string, balances: Balance[], prices: Prices): Position[] {
  return [...byAsset(balances)].flatMap(([asset, parts]) => {
    const priceUsd = knownPrice(asset, parts) ?? prices(asset);
    return (["wallet", "loan"] as const).flatMap((type) => {
      const ofType = parts.filter((part) => part.qty.isNegative() === (type === "loan"));
      if (ofType.length === 0) return [];
      const valueUsd = priceUsd && sum(ofType.map((part) => valueOf(part, priceUsd)));
      const qty = sum(ofType.map((part) => part.qty));
      return { accountId, asset, type, protocol: null, qty, priceUsd, valueUsd, stale: false };
    });
  });
}

const unvalued = ({ asset, qty }: Deposit): Balance => ({ asset, qty, valueUsd: null });

/** Whether `depositPositions` will ask for a price: of USDT alone it does not. */
export const depositsNeedPrices = (deposits: Deposit[]): boolean =>
  needsPrices(deposits.map(unvalued));

/** One position for a coin in a protocol, however many deposits it is in there. */
export const depositPositions = (
  accountId: string,
  deposits: Deposit[],
  prices: Prices,
): Position[] =>
  [...Map.groupBy(deposits, ({ protocol }) => protocol)].flatMap(([protocol, parts]) =>
    positionsOf(accountId, parts.map(unvalued), prices).map((position) => ({
      ...position,
      type: "deposit",
      protocol,
    })),
  );

/** The positions the source told no price of, priced by another. */
export const pricedBy = (positions: Position[], prices: OtherPrices): Position[] =>
  positions.map((position) => {
    const other = position.priceUsd === null ? prices(position.asset) : null;
    if (!other) return position;
    const { priceUsd, stale } = other;
    return { ...position, priceUsd, valueUsd: priceUsd && position.qty.times(priceUsd), stale };
  });

function byAsset(balances: Balance[]): Map<string, Balance[]> {
  return Map.groupBy(
    balances.filter(({ qty }) => !qty.isZero()),
    ({ asset }) => asset,
  );
}

/** A value of zero for a coin that is there means that the source has no price for it. */
const isValued = ({ valueUsd }: Balance) => valueUsd !== null && !valueUsd.isZero();

function knownPrice(asset: string, parts: Balance[]): Decimal | null {
  // A coin in one wallet keeps the value it came with, however small.
  const enough = (part: Balance) =>
    isValued(part) && (parts.length === 1 || part.valueUsd?.abs().gte(TELLS_PRICE));
  const told = parts.find(enough);
  if (told?.valueUsd) return told.valueUsd.div(told.qty);
  return asset === "USDT" ? ONE : null;
}

/** As the source counted it, not through a rounded price. */
const valueOf = (part: Balance, priceUsd: Decimal): Decimal =>
  (isValued(part) ? part.valueUsd : null) ?? part.qty.times(priceUsd);
