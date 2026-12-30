import { STABLES } from "./asset.ts";
import { type Chain, CHAINS } from "./chain.ts";

/** A coin on a chain as it calls itself, which proves nothing: anybody can make a "USDC". */
export type Token = {
  chain: Chain;
  /** Null: the chain's own coin, which has none. Undefined: the source does not tell it. */
  contract: string | null | undefined;
  symbol: string;
  /** The source knows who made it. */
  verified: boolean;
};

/** Only a contract in the record of the chain, or the chain's own coin, is called so. */
const RESERVED = new Set(
  [...Object.values(CHAINS).map(({ coin }) => coin), ...STABLES].map((name) => name.toUpperCase()),
);

/** The longest name of a coin: a token may have a whole advertisement for one. */
const LONGEST = 20;

/**
 * What the portfolio calls it. A coin has one name everywhere, so the name decides what it is added
 * up with, whether it is a dollar and what it cost. A dollar is known by its contract. Any other
 * coin keeps its symbol when the source has verified it; the rest are told apart by the contract,
 * `USDC (0x1234…abcd)`, and are nothing but themselves.
 */
export function assetOf({ chain, contract, symbol, verified }: Token): string {
  if (contract === null) return CHAINS[chain].coin;
  const known = knownToken(chain, contract);
  if (known) return known;
  const name = nameOf(symbol, LONGEST);
  return verified && name && !RESERVED.has(name.toUpperCase())
    ? name
    : `${name || "Token"} (${contract ? shortAddress(contract.toLowerCase()) : "unknown contract"})`;
}

/**
 * Whether `assetOf` has put the contract into the name: what stands before it is a stranger's word,
 * nothing to look a price up by. No coin of an exchange ends so.
 */
export const isNamedByContract = (asset: string): boolean => asset.endsWith(")");

/** What a stranger calls a token, as plain text of one line. */
export const nameOf = (text: string, longest: number): string =>
  text
    .normalize("NFKC")
    .replace(/[\p{C}\p{Z}]+/gu, " ")
    .trim()
    .slice(0, longest);

/** What a contract is, when the record of the chain has it. */
export const knownToken = (chain: Chain, contract: string | null | undefined): string | undefined =>
  contract ? CHAINS[chain].contracts[contract.toLowerCase()] : undefined;

/** Where a person sees a transaction. */
export const transactionUrl = (chain: Chain, hash: string): string =>
  `${CHAINS[chain].explorer}/tx/${hash}`;

const ADDRESS = /^0x[0-9a-f]{40}$/i;
export const isAddress = (text: string): boolean => ADDRESS.test(text);

/** Where a person sees a contract. `contract`: only what `isAddress` has let through. */
export const contractUrl = (chain: Chain, contract: string): string =>
  `${CHAINS[chain].explorer}/address/${contract}`;

/** `0xd8da…6045`: enough to tell one's own apart. */
export const shortAddress = (address: string): string =>
  `${address.slice(0, 6)}…${address.slice(-4)}`;
