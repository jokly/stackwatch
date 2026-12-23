import { expect, it } from "vitest";
import deposits from "../../../test/bybit/deposits.json";
import internal from "../../../test/bybit/internalDeposits.json";
import withdrawals from "../../../test/bybit/withdrawals.json";
import { Deposits, InternalDeposits, movesOf, Withdrawals } from "./moves.ts";

/** The recorded answer with its row in each of these statuses. */
const inStatuses = (answer: { result: { rows: object[] } }, ...statuses: (string | number)[]) => ({
  rows: statuses.map((status) => ({ ...answer.result.rows[0], status })),
});

it("a move is done, failed or on its way by the status of its kind", () => {
  const { moves, skipped } = movesOf(
    { from: 0, to: 1 },
    Deposits.parse(inStatuses(deposits, 3, 70012, 10012, 4, 70011, 1)).list,
    // The same number means another thing to a deposit from a user of Bybit.
    InternalDeposits.parse(inStatuses(internal, 2, 3, 1)).list,
    Withdrawals.parse(
      inStatuses(
        withdrawals,
        "success",
        "BlockchainConfirmed",
        "CancelByUser",
        "Reject",
        "Fail",
        "SomethingNew",
      ),
    ).list,
  );
  expect(skipped).toBe(0);
  expect(moves.map(({ kind, state }) => `${kind} ${state}`)).toEqual([
    "deposit done",
    "deposit done",
    "deposit done",
    "deposit failed",
    "deposit failed",
    "deposit pending",
    "internal done",
    "internal failed",
    "internal pending",
    "withdrawal done",
    "withdrawal done",
    "withdrawal failed",
    "withdrawal failed",
    "withdrawal failed",
    "withdrawal pending",
  ]);
});
