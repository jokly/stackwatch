import { type Decimal, sum, ZERO } from "../common/decimal.ts";
import {
  type Balance,
  type Position,
  type PositionPart,
  positionsOf,
  type PositionType,
} from "../portfolio/position.ts";
import { refuseFaults } from "../common/refusal.ts";
import { assetOf, isAddress, nameOf, shortAddress, type Token } from "../assets/token.ts";

/** An address on the chains, an account of its own. */
export type Wallet = { accountId: string; address: string; name: string };

const PREFIX = "evm:";

/** The letters of an address may be in any case: it is one wallet. */
export const walletOf = (address: string, name: string): Wallet => ({
  accountId: PREFIX + address.toLowerCase(),
  address,
  name: name || shortAddress(address),
});
export const isWallet = (accountId: string): boolean => accountId.startsWith(PREFIX);

/** Each is asked for every hour, one after another: the source lets 500 such requests a day. */
const MOST = 10;

/** Throws a `Refusal` with the names of the values. `connected`: the wallets that are read now. */
export function checkWallet(
  { accountId }: Pick<Wallet, "accountId">,
  connected: Pick<Wallet, "accountId" | "name">[],
): void {
  const same = connected.find((wallet) => wallet.accountId === accountId);
  refuseFaults({
    address: same
      ? `This address is in the list already: ${same.name}`
      : connected.length >= MOST
        ? `${MOST} addresses are the most: disconnect one first`
        : null,
  });
}

/** A token in a wallet or in a protocol, as the source tells it. */
export type HeldToken = Token & {
  type: PositionType;
  /** Null for what lies in the wallet itself. */
  protocol: string | null;
  /** Above zero, also for a loan. */
  qty: Decimal;
  valueUsd: Decimal | null;
  priceUsd: Decimal | null;
  /** The contract of the share token the wallet got for a deposit, on the same chain. */
  receipt: string | null;
  /** What the share token calls itself, when the source tells it. */
  receiptName?: string | null;
};

/** The longest name of a share token that is kept. */
const LONGEST = 40;

/**
 * One position for a coin, whatever chains it is on, unless it is in different protocols. A token
 * that nobody has verified and nobody tells the price of is left out: they come by themselves, by
 * the hundred.
 */
export function walletPositions(accountId: string, tokens: HeldToken[]): Position[] {
  const named = tokens
    .filter((token) => token.verified || isPriced(token))
    .map((token) => ({ ...token, asset: assetOf(token) }));
  const prices = new Map(
    named.flatMap(({ asset, priceUsd }) => (priceUsd?.gt(ZERO) ? [[asset, priceUsd]] : [])),
  );
  return [...Map.groupBy(named, ({ type }) => type)].flatMap(([type, ofType]) =>
    [...Map.groupBy(ofType, ({ protocol }) => protocol)].flatMap(([protocol, held]) =>
      positionsOf(
        accountId,
        type === "loan" ? held.map(owed) : held,
        (asset) => prices.get(asset) ?? null,
      ).map((position) => ({
        ...position,
        type,
        protocol,
        parts: partsOf(
          held.filter(({ asset }) => asset === position.asset),
          type,
        ),
      })),
    ),
  );
}

/** One for each contract on each chain. What is not an address is left out: it would go into a link. */
function partsOf(tokens: HeldToken[], type: PositionType): PositionPart[] {
  const parts = tokens
    .filter(({ qty }) => !qty.isZero())
    .map(({ chain, contract, receipt, receiptName, qty }): PositionPart => {
      const share = receipt !== null && isAddress(receipt) ? receipt : null;
      return {
        chain,
        qty: type === "loan" ? qty.negated() : qty,
        contract: contract && !isAddress(contract) ? undefined : contract,
        receipt: share,
        receiptName: (share && nameOf(receiptName ?? "", LONGEST)) || null,
      };
    });
  return [...Map.groupBy(parts, (one) => `${one.chain} ${one.contract} ${one.receipt}`).values()]
    .flatMap(([first, ...rest]) =>
      first ? { ...first, qty: sum([first, ...rest].map(({ qty }) => qty)) } : [],
    )
    .toSorted((a, b) => b.qty.abs().comparedTo(a.qty.abs()) ?? 0);
}

const isPriced = ({ valueUsd, priceUsd }: HeldToken) =>
  [valueUsd, priceUsd].some((number) => number?.gt(ZERO));
const owed = ({ asset, qty, valueUsd }: Balance): Balance => ({
  asset,
  qty: qty.negated(),
  valueUsd: valueUsd && valueUsd.negated(),
});
