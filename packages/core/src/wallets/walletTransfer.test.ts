import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import type { HeldToken } from "./wallet.ts";
import {
  canShrink,
  foundIn,
  isSettled,
  nextSpan,
  receiptsOf,
  SPAN,
  transfersOf,
  transferWindow,
  type WalletTransaction,
} from "./walletTransfer.ts";

const WALLET = "evm:0x1";
const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const USDT = "0xfde4c96c8593536e31f229ea8f37b2ada2699bb2";
const SUSDS = "0x5875eee11cf8398102fdad704c9e96607675467a";
const USDS = "0x820c137fa70c8691f0e44dc420a5e53c168921dc";
const SHARE = "0xbeef000000000000000000000000000000000001";
const AT = Date.UTC(2026, 11, 16);
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const held = (change: Partial<HeldToken>): HeldToken => ({
  chain: "base",
  contract: USDC,
  symbol: "USDC",
  verified: true,
  type: "deposit",
  protocol: "Morpho",
  qty: decimal("1000"),
  valueUsd: decimal("1000"),
  priceUsd: decimal("1"),
  receipt: SHARE,
  ...change,
});
const receipts = receiptsOf(WALLET, [held({})]);

/** `in 950 0xbeef…`: a coin that came in. */
function transaction(kind: string, ...moved: string[]): WalletTransaction {
  return {
    chain: "base",
    hash: `0x${kind}`,
    at: AT,
    kind,
    confirmed: true,
    moved: moved.map((one) => {
      const [direction, qty, contract] = one.split(" ");
      return {
        direction: direction === "in" ? "in" : "out",
        qty: decimal(qty ?? ""),
        contract: contract === "ETH" ? null : contract,
      };
    }),
  };
}
/** Deposit, direction and quantity; and the hashes of the unmatched. */
function found(...transactions: WalletTransaction[]) {
  const { transfers, unmatched } = transfersOf(WALLET, transactions, receipts);
  return {
    transfers: transfers.map((one) =>
      [one.protocol, one.asset, one.direction, one.qty.toFixed(), one.hash].join(" "),
    ),
    unmatched: unmatched.map(({ hash }) => hash),
  };
}

it("a share token of a deposit of dollars is its receipt; of any other, there is none", () => {
  expect(receipts).toEqual([
    {
      accountId: WALLET,
      protocol: "Morpho",
      asset: "USDC",
      chain: "base",
      contract: SHARE,
      coin: USDC,
    },
  ]);
  const others = [
    held({ contract: null, symbol: "ETH" }),
    held({ type: "wallet", protocol: null, receipt: null }),
  ];
  expect(receiptsOf(WALLET, others)).toEqual([]);
});

it("the share token in and the coin out is a transfer in, of the coin; and back out", () => {
  expect(
    found(
      transaction("deposit", `in 950.5 ${SHARE}`, `out 1000 ${USDC}`),
      transaction("withdraw", `out 950.5 ${SHARE}`, `in 1003.25 ${USDC}`),
    ),
  ).toEqual({
    transfers: ["Morpho USDC in 1000 0xdeposit", "Morpho USDC out 1003.25 0xwithdraw"],
    unmatched: [],
  });
});

it("sUSDS is its own share token, and any dollar pays for it", () => {
  expect(
    found(
      transaction("trade", `in 480 ${SUSDS}`, `out 500 ${USDC}`),
      transaction("trade", `out 100 ${SUSDS}`, `in 105 ${USDT}`),
    ),
  ).toEqual({
    transfers: ["Sky sUSDS in 500 0xtrade", "Sky sUSDS out 105 0xtrade"],
    unmatched: [],
  });
});

it("a deposit is of the dollars less what came back: a swap on the way, the change", () => {
  expect(
    found(
      transaction("a", `out 500 ${USDC}`, `in 500 ${USDS}`, `out 500 ${USDS}`, `in 446 ${SUSDS}`),
      transaction("b", `out 500 ${USDC}`, `in 20 ${USDC}`, `in 428 ${SUSDS}`),
      transaction("c", `out 1000 ${USDC}`, `in 10 ${USDC}`, `in 940 ${SHARE}`),
      transaction("d", `out 500 ${USDT}`, `in 500 ${USDC}`, `out 500 ${USDC}`, `in 475 ${SHARE}`),
    ),
  ).toEqual({
    transfers: [
      "Sky sUSDS in 500 0xa",
      "Sky sUSDS in 480 0xb",
      "Morpho USDC in 990 0xc",
      "Morpho USDC in 500 0xd",
    ],
    unmatched: [],
  });
});

it("a withdrawal counts a swap on the way once, and all that left the deposit, also if spent", () => {
  expect(
    found(
      transaction("a", `out 446 ${SUSDS}`, `in 500 ${USDS}`, `out 500 ${USDS}`, `in 500 ${USDC}`),
      transaction("b", `out 950 ${SHARE}`, `in 1000 ${USDC}`, `out 400 ${USDC}`),
      transaction("c", `out 446 ${SUSDS}`, `in 500 ${USDS}`, `out 500 ${USDS}`, "in 0.1 ETH"),
      // Swapped together with 100 of one's own.
      transaction("d", `out 446 ${SUSDS}`, `out 100 ${USDC}`, `in 600 ${USDT}`),
    ),
  ).toEqual({
    transfers: [
      "Sky sUSDS out 500 0xa",
      "Morpho USDC out 1000 0xb",
      "Sky sUSDS out 500 0xc",
      "Sky sUSDS out 500 0xd",
    ],
    unmatched: [],
  });
});

it("a share whose dollars about all came back, or were bought with another coin, is unmatched", () => {
  expect(
    found(
      transaction("zero", `out 500 ${USDC}`, `in 500 ${USDS}`, `in 446 ${SUSDS}`),
      transaction("cents", `out 500 ${USDC}`, `in 499.9 ${USDS}`, `in 446 ${SUSDS}`),
      transaction("less", `out 500 ${USDC}`, `in 600 ${USDS}`, `in 446 ${SUSDS}`),
      // 100 of one's own and 400 for the ether: 500 went in, not 100.
      transaction("bought", "out 0.1 ETH", `in 400 ${USDS}`, `out 500 ${USDS}`, `in 446 ${SUSDS}`),
    ),
  ).toEqual({ transfers: [], unmatched: ["0xzero", "0xcents", "0xless", "0xbought"] });
});

it("what moves no share token is no transfer: a swap, a coin from the exchange, a reward", () => {
  expect(
    found(
      transaction("trade", `out 100 ${USDC}`, `in 99.9 ${USDT}`),
      transaction("receive", `in 5000 ${USDC}`),
      transaction("claim", "in 12 0xmerkl"),
      // A deposit of what is not a dollar earns no income of Stables.
      transaction("deposit", "out 1 ETH", "in 1 0xaweth"),
    ),
  ).toEqual({ transfers: [], unmatched: [] });
});

it("a swap of one dollar for another is no transfer, whatever the source calls it", () => {
  expect(
    found(
      transaction("deposit", `out 500 ${USDC}`, `in 500 ${USDS}`),
      transaction("withdraw", `out 500 ${USDS}`, `in 500 ${USDC}`),
      transaction("deposit", `out 100 ${USDT}`, `in 99.9 ${USDC}`),
      transaction("deposit", `out 500 ${USDC}`, `in 475 ${USDS}`),
      // As much in all.
      transaction("deposit", `out 300 ${USDC}`, `out 200 ${USDT}`, `in 499 ${USDS}`),
      // The deposit after it is counted once, by what was put in.
      transaction("trade", `out 500 ${USDS}`, `in 480 ${SUSDS}`),
    ),
  ).toEqual({ transfers: ["Sky sUSDS in 500 0xtrade"], unmatched: [] });
});

it("dollars one way, with a token not known, or of another amount may be a deposit: unmatched", () => {
  const maybe = [
    ["out-only", `out 500 ${USDC}`],
    ["in-only", `in 500 ${USDC}`],
    ["not-known", `out 500 ${USDC}`, `in 5 ${USDS}`, "in 495 0xunknownshare"],
    // The source does not tell the contract.
    ["not-told", `out 500 ${USDC}`, `in 5 ${USDS}`, "in 495"],
    ["change", `out 500 ${USDC}`, `in 5 ${USDC}`],
    ["same-coin", `out 500 ${USDC}`, `in 499 ${USDC}`],
    ["reward", `out 500 ${USDC}`, `in 2 ${USDS}`],
    ["change-and-reward", `out 1000 ${USDC}`, `in 990 ${USDC}`, `in 2 ${USDS}`],
    ["too-little", `out 500 ${USDC}`, `in 474.99 ${USDS}`],
    ["too-much", `out 500 ${USDC}`, `in 525.01 ${USDS}`],
  ].map(([hash = "", ...moved]) => ({ ...transaction("deposit", ...moved), hash }));
  expect(found(...maybe)).toEqual({
    transfers: [],
    unmatched: maybe.map(({ hash }) => hash),
  });
});

it("a transaction that failed or waits is no transfer", () => {
  const failed = {
    ...transaction("deposit", `in 950 ${SHARE}`, `out 1000 ${USDC}`),
    confirmed: false,
  };
  expect(found(failed)).toEqual({ transfers: [], unmatched: [] });
});

it("a share token without its coin, or dollars into a deposit not known, is unmatched", () => {
  expect(
    found(
      // Paid with another coin.
      transaction("deposit", `in 950 ${SHARE}`, "out 0.3 ETH"),
      // From another wallet of one's own.
      transaction("receive", `in 950 ${SHARE}`),
      transaction("withdraw", `in 1000 ${USDC}`, "out 1000 0xunknownshare"),
      // Into two deposits at once: how much went into each is not known.
      transaction("trade", `in 950 ${SHARE}`, `in 480 ${SUSDS}`, `out 1500 ${USDC}`),
    ),
  ).toEqual({ transfers: [], unmatched: ["0xdeposit", "0xreceive", "0xwithdraw", "0xtrade"] });
});

it("history is asked from the connection, a week at once, then on from a day back", () => {
  const now = AT + 100 * DAY;
  const cursor = { syncedTo: null, connectedAt: AT, span: SPAN };
  expect(transferWindow(cursor, now)).toEqual({ from: AT, to: AT + 7 * DAY });
  expect(transferWindow({ ...cursor, syncedTo: AT + 7 * DAY }, now)).toEqual({
    from: AT + 6 * DAY,
    to: AT + 14 * DAY,
  });
  expect(transferWindow({ ...cursor, syncedTo: now - HOUR }, now)).toEqual({
    from: now - HOUR - DAY,
    to: now,
  });
});

it("a window with too much in it is asked for in halves, and the day back shrinks too", () => {
  expect(nextSpan(SPAN, false)).toBe(SPAN / 2);
  // It stops shrinking, and stays.
  let span = SPAN;
  while (canShrink(span)) span = nextSpan(span, false);
  expect(nextSpan(span, false)).toBe(span);
  expect(nextSpan(2 * DAY, true)).toBe(4 * DAY);
  expect(nextSpan(5 * DAY, true)).toBe(SPAN);
  const cursor = { syncedTo: AT, connectedAt: AT - DAY, span: HOUR };
  expect(transferWindow(cursor, AT + DAY)).toEqual({ from: AT - HOUR, to: AT + HOUR });
  // Up to now the source may not know of the last day yet.
  expect(transferWindow(cursor, AT + MINUTE)).toEqual({ from: AT - DAY, to: AT + MINUTE });
});

it("an unmatched transaction is asked about only once it is not read again", () => {
  expect(isSettled(AT, AT + DAY)).toBe(false);
  expect(isSettled(AT, AT + DAY + 1)).toBe(true);
  expect(isSettled(AT, null)).toBe(false);
});

it("a found transfer is in the coin of its deposit; one of a share token, in dollars", () => {
  expect(foundIn("USDC")).toBe("USDC");
  expect(foundIn("sUSDS")).toBe("USD");
});
