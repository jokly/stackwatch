import { type Decimal, ZERO } from "../common/decimal.ts";

const DAY = 24 * 3_600_000;
/** A price this old is of a market that is gone. */
const OLD = 30 * DAY;

/** A coin on a chain, by DefiLlama's name of it: `ethereum`. Empty for a chain's own coin. */
export type Contract = { chain: string; contract: string };
/** What DefiLlama tells of a token. `at`: when the price was the market's. */
export type TokenPrice = { priceUsd: Decimal; at: number };
/** A price of another source than the position's: `stale` when it is carried over, or none came. */
export type OtherPrice = { priceUsd: Decimal | null; stale: boolean };
/** Null: the source has nothing to say of the asset. */
export type OtherPrices = (asset: string) => OtherPrice | null;
/** A coin of an exchange that no spot price is known of. `token` is null: none to ask for. */
export type PriceLink = { asset: string; token: Contract | null; checkedAt: number };

/** The token to ask the price of. Into DefiLlama's address as it is, so nothing but letters and digits. */
export const tokenOf = (contracts: Contract[]): Contract | null =>
  contracts.find(({ contract }) => /^[A-Za-z0-9]+$/.test(contract)) ?? null;

/** As DefiLlama asks and answers: `ethereum:0x…`, in the letters the exchange gave. */
export const keyOf = ({ chain, contract }: Contract): string => `${chain}:${contract}`;

/**
 * Of a coin that the market asked was told of. Zero when it has no price or an old one: no market
 * trades it, and so its whole loss is in the PnL.
 */
export const marketPrice = (told: TokenPrice | undefined, now: number): Decimal =>
  told && now - told.at <= OLD ? told.priceUsd : ZERO;
