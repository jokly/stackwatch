import { isStable } from "../assets/asset.ts";
import { type DepositKey, depositOf, isShare } from "../deposits/deposit.ts";
import { type Decimal, isClose, sum, ZERO } from "../common/decimal.ts";
import type { Chain } from "../assets/chain.ts";
import { assetOf, knownToken } from "../assets/token.ts";
import type { TimeWindow } from "../trades/tradeHistory.ts";
import type { Transfer } from "../deposits/transfer.ts";
import type { HeldToken } from "./wallet.ts";

/** The share token a wallet got for a deposit of dollars: what moves it, moves the deposit. */
export type Receipt = DepositKey & {
  chain: Chain;
  contract: string;
  /** The contract of the coin the deposit is in. */
  coin: string;
};

/** A transaction of a wallet, as the source tells it. */
export type WalletTransaction = {
  chain: Chain;
  hash: string;
  at: number;
  /** `deposit` into a protocol, `withdraw` out of it; any other as the source calls it. */
  kind: string;
  /** Neither failed nor still waiting. */
  confirmed: boolean;
  /**
   * The coins that came into the wallet or left it. The contract is null for the chain's own coin,
   * undefined for what the source does not tell the contract of.
   */
  moved: { contract: string | null | undefined; direction: "in" | "out"; qty: Decimal }[];
};

type Moved = WalletTransaction["moved"][number];
/** What coin pays for a share. */
type Payable = { paysFor: (contract: string | null | undefined) => boolean };

/** A transfer found in the history of a wallet. */
export type FoundTransfer = Transfer & Pick<WalletTransaction, "chain" | "hash">;
/** A transaction that looks like a transfer, but of which the deposit or the amount is not known. */
export type Unmatched = Pick<WalletTransaction, "chain" | "hash" | "at">;

/** The share tokens of a wallet's deposits of dollars. */
export function receiptsOf(accountId: string, tokens: HeldToken[]): Receipt[] {
  return tokens.flatMap((token) => {
    const asset = assetOf(token);
    const deposit = isStable(asset) ? depositOf({ accountId, ...token, asset }) : null;
    const { chain, receipt, contract } = token;
    return deposit && receipt && contract
      ? [{ ...deposit, chain, contract: receipt, coin: contract }]
      : [];
  });
}

/** What the source calls a transaction into a protocol or out of it. */
const PROTOCOL_KINDS = new Set(["deposit", "withdraw"]);

/**
 * The transfers in the transactions of a wallet. A transaction moves a deposit when the deposit's
 * share token comes in or goes out, and the coin of the deposit goes the other way: `paidFor` tells
 * how much. The share token of a deposit that is a token itself (sUSDS) is the token, and any
 * dollar pays for it: its income is counted in dollars. What moves a share token without its coin
 * or for an amount not known, or more than one share token, or is a deposit of dollars to the
 * source and moves no share token known, is `unmatched`; but not a swap of one dollar for another,
 * which the source may call a deposit too.
 */
export function transfersOf(
  accountId: string,
  transactions: WalletTransaction[],
  receipts: Receipt[],
): { transfers: FoundTransfer[]; unmatched: Unmatched[] } {
  const transfers: FoundTransfer[] = [];
  const unmatched: Unmatched[] = [];
  for (const transaction of transactions) {
    const { chain, hash, at, kind, moved, confirmed } = transaction;
    if (!confirmed) continue;
    const shares = moved.flatMap((share) => {
      const deposit = depositBy(accountId, chain, share.contract, receipts);
      return deposit ? [{ ...share, ...deposit }] : [];
    });
    // Two deposits in one go: what each was paid is not told apart.
    const found = (shares.length > 1 ? [] : shares).flatMap((share) => {
      const { protocol, asset, direction } = share;
      const qty = paidFor(share, chain, moved);
      return qty ? [{ accountId, protocol, asset, direction, qty, at, chain, hash }] : [];
    });
    transfers.push(...found);
    const dollars = moved.some(({ contract }) => isStable(knownToken(chain, contract) ?? ""));
    if (
      found.length < shares.length ||
      (shares.length === 0 && PROTOCOL_KINDS.has(kind) && dollars && !isSwap(chain, moved))
    )
      unmatched.push({ chain, hash, at });
  }
  return { transfers, unmatched };
}

/** A coin that pays for a share. Another share does not: it is a deposit of its own. */
const isDollar = (chain: Chain, contract: string | null | undefined): boolean => {
  const coin = knownToken(chain, contract);
  return coin !== undefined && isStable(coin) && !isShare(coin);
};

/** How much was put into the deposit for a share, or taken out for it. Null: not known. */
function paidFor(
  { direction, paysFor }: Pick<Moved, "direction"> & Payable,
  chain: Chain,
  moved: Moved[],
): Decimal | null {
  const paid = moved.filter((one) => one.direction !== direction && paysFor(one.contract));
  if (paid.length === 0) return null;
  const total = sum(paid.map(({ qty }) => qty));
  const isBack = moved.some((one) => one.direction === direction && paysFor(one.contract));
  const dollars = moved.filter(({ contract }) => isDollar(chain, contract));
  // Taken out, and no other dollar moved: what went on, wherever to, has left the deposit as well.
  const isSpent =
    direction === "out" && new Set(dollars.map(({ contract }) => contract)).size === 1;
  if (!isBack || isSpent) return total;
  // With another coin paid too, the dollars that came back are the change or were bought with it.
  if (moved.some((one) => one.direction !== direction && !isDollar(chain, one.contract)))
    return null;
  // A swap of dollars on the way goes both in and out, and the change comes back.
  const net = netIn(dollars);
  const qty = direction === "in" ? net.negated() : net;
  // About all came back: what is left is the cost of a swap, not of the share.
  return qty.gt(ZERO) && !isClose(total.minus(qty), total) ? qty : null;
}

/** What came in less what went out. */
const netIn = (moved: Moved[]): Decimal =>
  sum(moved.map(({ direction, qty }) => (direction === "in" ? qty : qty.negated())));

/**
 * Only known dollars moved, and about as much came in one as went in another. The change of a
 * coin is taken off what went first: a deposit with change and a reward is no swap.
 */
function isSwap(chain: Chain, moved: Moved[]): boolean {
  const coins = Map.groupBy(moved, ({ contract }) => knownToken(chain, contract) ?? "");
  if (![...coins.keys()].every(isStable)) return false;
  const got = sum([...coins.values()].map(netIn).filter((qty) => qty.gt(ZERO)));
  const paid = got.minus(netIn(moved));
  return paid.gt(ZERO) && isClose(got, paid);
}

/** The deposit a token is the share of, and what coin pays for it; null when it is none. */
function depositBy(
  accountId: string,
  chain: Chain,
  contract: string | null | undefined,
  receipts: Receipt[],
): (DepositKey & Payable) | null {
  const receipt = receipts.find(
    (one) => one.accountId === accountId && one.chain === chain && one.contract === contract,
  );
  if (receipt) {
    const { protocol, asset, coin } = receipt;
    return { accountId, protocol, asset, paysFor: (paid) => paid === coin };
  }
  const asset = knownToken(chain, contract);
  const deposit =
    asset && isShare(asset)
      ? depositOf({ accountId, asset, type: "wallet", protocol: null })
      : null;
  return (
    deposit && {
      ...deposit,
      paysFor: (paid) => isDollar(chain, paid),
    }
  );
}

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** How much history is asked for at once, unless it was too much. */
export const SPAN = 7 * DAY;
/** Shorter than this, a window that is still too much is left to fail. */
const LEAST_SPAN = 15 * MINUTE;
/** The source learns of a transaction some time after it is mined: so much is asked again. */
const OVERLAP = DAY;

/** How far a wallet's history is looked through, and how much is asked for next. */
export type HistoryCursor = { syncedTo: number | null; connectedAt: number; span: number };

/**
 * What to ask for next: from the wallet's connection, since the income is counted from a snapshot,
 * then on from where it stopped. A window up to now goes a day back; one behind, which the source
 * knows all of, no further back than the `span`.
 */
export function transferWindow(
  { syncedTo, connectedAt, span }: HistoryCursor,
  now: number,
): TimeWindow {
  if (syncedTo === null) return { from: connectedAt, to: Math.min(connectedAt + span, now) };
  const to = Math.min(syncedTo + span, now);
  // shortcut: a wallet with more than three pages in a day stays stuck at now; none is so busy.
  return { from: syncedTo - (to === now ? OVERLAP : Math.min(OVERLAP, span)), to };
}

/** Half after a window that had more than the source gives at once; back up to `SPAN` after one that did not. */
export const nextSpan = (span: number, complete: boolean): number =>
  complete ? Math.min(span * 2, SPAN) : Math.max(span / 2, LEAST_SPAN);

/** Whether a smaller span can still help. */
export const canShrink = (span: number): boolean => span > LEAST_SPAN;

/**
 * Whether an unmatched transaction is asked about: not while it is read again, for a later sync
 * may know its deposit then. A person who wrote it down by hand would see it counted twice.
 */
export const isSettled = (at: number, syncedTo: number | null): boolean =>
  syncedTo !== null && at < syncedTo - OVERLAP;

/**
 * The coin a found transfer's quantity is of: that of the deposit. A share token is paid for with
 * any dollar, so its transfers are in dollars.
 */
export const foundIn = (asset: string): string => (isShare(asset) ? "USD" : asset);
