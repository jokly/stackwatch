import { ZERO } from "@stackwatch/core/common/decimal";
import type { Move, MoveKind, MoveState } from "@stackwatch/core/moves/move";
import type { TimeWindow } from "@stackwatch/core/trades/tradeHistory";
import { z } from "zod";
import { number, numberOrZero, time } from "./fields.ts";

/**
 * Of `deposit/query-record`, `deposit/query-internal-record` and `withdraw/query-record`. A row that
 * cannot be read is null: the rest of the window is kept, and the status tells of it.
 */
const pagedRows = <Row extends z.ZodType>(row: Row) =>
  z
    .object({ rows: z.array(z.unknown()), nextPageCursor: z.string().nullish() })
    .transform(({ rows, nextPageCursor }) => ({
      list: rows.map((one): z.output<Row> | null => row.safeParse(one).data ?? null),
      nextPageCursor,
    }));
// What Bybit does not know of an old move it may leave out: the chain, the hash, the address.

/** Empty while it is not credited: there is no other time of a deposit. */
const timeOrNone = z.union([z.literal(["", "0"]).transform(() => null), time]);
export const Deposits = pagedRows(
  z.object({
    id: z.string().min(1),
    coin: z.string().min(1),
    chain: z.string().nullish(),
    amount: number,
    depositFee: numberOrZero,
    txID: z.string().nullish(),
    fromAddress: z.string().nullish(),
    status: z.number(),
    successAt: timeOrNone,
  }),
);
/** From another user of Bybit. Its `address` is the sender's email or phone: never kept. */
export const InternalDeposits = pagedRows(
  z.object({
    id: z.string().min(1),
    coin: z.string().min(1),
    amount: number,
    status: z.number(),
    /** In seconds. */
    createdTime: time.transform((seconds) => seconds * 1000),
  }),
);
export const Withdrawals = pagedRows(
  z.object({
    withdrawId: z.string().min(1),
    coin: z.string().min(1),
    chain: z.string().nullish(),
    amount: number,
    withdrawFee: numberOrZero,
    txID: z.string().nullish(),
    /** For one inside Bybit, the UID of whom it went to: not kept. */
    toAddress: z.string().nullish(),
    /** 0: on a chain; 1: inside Bybit. */
    withdrawType: z.number(),
    status: z.string(),
    createTime: time,
  }),
);
/** The statuses that end a move; any other, one not known too, is still on its way. */
const ENDS: Record<MoveKind, Record<string, Exclude<MoveState, "pending">>> = {
  // 70012: it stayed after a rollback was checked; 10012: credited to the funding pool.
  deposit: { "3": "done", "70012": "done", "10012": "done", "4": "failed", "70011": "failed" },
  internal: { "2": "done", "3": "failed" },
  withdrawal: {
    success: "done",
    BlockchainConfirmed: "done",
    CancelByUser: "failed",
    Reject: "failed",
    Fail: "failed",
  },
};
const stateOf = (kind: MoveKind, status: string | number): MoveState =>
  ENDS[kind][status] ?? "pending";

const move = (kind: MoveKind, row: Omit<Move, "kind">): Move => ({ kind, ...row });
const read = <Row>(rows: (Row | null)[]) => rows.filter((row) => row !== null);

/**
 * The rows of the three answers of a window as moves, and how many could not be read. A deposit not
 * credited yet has no time: it gets the start of the window it is first found in, which is not after
 * it was made, so that it is asked about again while it is on its way. One that never is credited
 * keeps it.
 */
export function movesOf(
  window: TimeWindow,
  deposits: z.infer<typeof Deposits>["list"],
  internal: z.infer<typeof InternalDeposits>["list"],
  withdrawals: z.infer<typeof Withdrawals>["list"],
): { moves: Move[]; skipped: number } {
  const moves = [
    ...read(deposits).map((row) => {
      const state = stateOf("deposit", row.status);
      return move("deposit", {
        externalId: row.id,
        asset: row.coin,
        qty: row.amount,
        feeQty: row.depositFee,
        chain: row.chain || null,
        address: row.fromAddress || null,
        txId: row.txID || null,
        state,
        at: state === "done" && row.successAt !== null ? row.successAt : window.from,
      });
    }),
    ...read(internal).map((row) =>
      move("internal", {
        externalId: row.id,
        asset: row.coin,
        qty: row.amount,
        feeQty: ZERO,
        chain: null,
        address: null,
        txId: null,
        state: stateOf("internal", row.status),
        at: row.createdTime,
      }),
    ),
    ...read(withdrawals).map((row) => {
      const onChain = row.withdrawType === 0;
      return move("withdrawal", {
        externalId: row.withdrawId,
        asset: row.coin,
        qty: row.amount,
        feeQty: row.withdrawFee,
        chain: onChain ? row.chain || null : null,
        address: onChain ? row.toAddress || null : null,
        txId: row.txID || null,
        state: stateOf("withdrawal", row.status),
        at: row.createTime,
      });
    }),
  ];
  return { moves, skipped: deposits.length + internal.length + withdrawals.length - moves.length };
}
