import { type DepositKey, isSameDeposit } from "./deposit.ts";
import { type Decimal, ZERO } from "../common/decimal.ts";
import { wrongTime } from "../trades/manualTrade.ts";
import { feedOf, type InterestFeed } from "./payout.ts";
import { refuseFaults } from "../common/refusal.ts";

export const DIRECTIONS = ["in", "out"] as const;

/** Money put into a deposit or taken out of it, as a person writes it down: it is not an income. */
export type Transfer = DepositKey & {
  direction: (typeof DIRECTIONS)[number];
  /** Of the coin that is put in, `paidIn`: for sUSDS it is USDS. */
  qty: Decimal;
  at: number;
};

/** Throws a `Refusal` with the names of the values. `known`: the deposits there have been. */
export function checkTransfer(
  transfer: Transfer,
  known: DepositKey[],
  feeds: InterestFeed[],
  now: number,
): void {
  refuseFaults({
    deposit: feedOf(feeds, transfer)
      ? "The exchange tells the income of this deposit itself"
      : known.some((deposit) => isSameDeposit(deposit, transfer))
        ? null
        : "There has been no such deposit in the snapshots",
    qty: transfer.qty.gt(ZERO) ? null : "Enter an amount above zero",
    at: wrongTime(transfer.at, now),
  });
}
