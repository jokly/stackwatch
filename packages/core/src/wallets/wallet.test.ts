import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import { Refusal } from "../common/refusal.ts";
import { checkWallet, type HeldToken, walletOf, walletPositions } from "./wallet.ts";

const token = (
  qty: string,
  valueUsd: string | null,
  change: Partial<HeldToken> = {},
): HeldToken => ({
  chain: "ethereum",
  contract: null,
  symbol: "ETH",
  verified: true,
  type: "wallet",
  protocol: null,
  qty: decimal(qty),
  valueUsd: valueUsd === null ? null : decimal(valueUsd),
  priceUsd: null,
  receipt: null,
  ...change,
});
/** Type, protocol, asset, quantity, price and value. */
const positions = (...tokens: HeldToken[]) =>
  walletPositions("evm:0x1", tokens).map((one) =>
    [one.type, one.protocol, one.asset, one.qty, one.priceUsd, one.valueUsd]
      .map((part) => part?.toString() ?? "none")
      .join(" "),
  );

it("a coin is one position on all chains, but apart in each protocol", () => {
  const aave = { type: "deposit", protocol: "Aave" } as const;
  expect(
    positions(
      token("0.5", "1000"),
      token("1.5", "3000", { chain: "base" }),
      token("1", "2000", aave),
      token("2", "4000", { ...aave, chain: "base" }),
      token("1", "2000", { ...aave, protocol: "Morpho" }),
      token("3", "6000", { ...aave, type: "loan" }),
    ),
  ).toEqual([
    "wallet none ETH 2 2000 4000",
    "deposit Aave ETH 3 2000 6000",
    "deposit Morpho ETH 1 2000 2000",
    "loan Aave ETH -3 2000 -6000",
  ]);
});

it("a value nobody tells is counted by the price of the coin, or is not known", () => {
  expect(positions(token("2", null, { priceUsd: decimal("2000") }))).toEqual([
    "wallet none ETH 2 2000 4000",
  ]);
  expect(positions(token("2", null))).toEqual(["wallet none ETH 2 none none"]);
});

it("a token nobody has verified is left out when it has no price either", () => {
  const stranger = { contract: `0x${"ab".repeat(20)}`, symbol: "GIFT", verified: false };
  expect(
    positions(
      token("5000", null, stranger),
      token("5000", "0", stranger),
      token("7", "14", { ...stranger, symbol: "NEW" }),
    ),
  ).toEqual(["wallet none NEW (0xabab…abab) 7 2 14"]);
});

it("more than ten addresses are refused", () => {
  const wallets = Array.from({ length: 10 }, (_, i) => walletOf(`0x${String(i).repeat(40)}`, ""));
  const eleventh = walletOf(`0x${"a".repeat(40)}`, "");
  expect(() => checkWallet(eleventh, wallets)).toThrow(Refusal);
  expect(() => checkWallet(eleventh, wallets.slice(1))).not.toThrow();
});
