import { expect, it, vi } from "vitest";
import type * as chains from "./chain.ts";
import { assetOf, contractUrl, type Token, transactionUrl } from "./token.ts";

/** A chain nobody has, next to the real ones. */
const MADE_UP = "made-up" as chains.Chain;
vi.mock("./chain.ts", async (original) => ({
  CHAINS: {
    ...(await original<typeof chains>()).CHAINS,
    "made-up": {
      name: "Made-up",
      coin: "MADE",
      explorer: "https://explorer.example",
      contracts: { "0xabcd000000000000000000000000000000000001": "USDC" },
    },
  },
}));

const token = (change: Partial<Token>): Token => ({
  chain: "ethereum",
  contract: "0x1234000000000000000000000000000000005678",
  symbol: "AERO",
  verified: true,
  ...change,
});

it("a dollar is known by its contract on its chain, not by what it calls itself", () => {
  const usdc = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
  expect(assetOf(token({ contract: usdc, symbol: "USD Coin", verified: false }))).toBe("USDC");
  // The same address on another chain is another token.
  expect(assetOf(token({ contract: usdc, chain: "base", symbol: "USDC" }))).toBe(
    "USDC (0xa0b8…eb48)",
  );
});

it("only the chain's own coin is ETH", () => {
  expect(assetOf(token({ contract: null, symbol: "ETH" }))).toBe("ETH");
  expect(assetOf(token({ symbol: "ETH" }))).toBe("ETH (0x1234…5678)");
  expect(assetOf(token({ symbol: "ETH", contract: undefined, verified: false }))).toBe(
    "ETH (unknown contract)",
  );
});

it("a name is taken only by a verified token that is no dollar", () => {
  const names = ["AERO", "usdc", "SUSDS", "ＵＳＤＣ", "USDC​", " "];
  expect(names.map((symbol) => assetOf(token({ symbol })))).toEqual([
    "AERO",
    "usdc (0x1234…5678)",
    "SUSDS (0x1234…5678)",
    "USDC (0x1234…5678)",
    "USDC (0x1234…5678)",
    "Token (0x1234…5678)",
  ]);
  expect(assetOf(token({ verified: false }))).toBe("AERO (0x1234…5678)");
});

it("an advertisement in place of a name is cut", () => {
  const symbol = "Visit example.com\nto claim 5000 USDC";
  expect(assetOf(token({ symbol, verified: false }))).toBe("Visit example.com to (0x1234…5678)");
});

it("a chain with a coin of its own needs only its record", () => {
  expect(assetOf(token({ chain: MADE_UP, contract: null, symbol: "ETH" }))).toBe("MADE");
  // Anybody's token on another chain is not that coin, nor is the coin of another chain here.
  expect(assetOf(token({ symbol: "MADE" }))).toBe("MADE (0x1234…5678)");
  expect(assetOf(token({ chain: MADE_UP, symbol: "ETH" }))).toBe("ETH (0x1234…5678)");
  const dollar = "0xABCD000000000000000000000000000000000001";
  expect(assetOf(token({ chain: MADE_UP, contract: dollar, symbol: "?" }))).toBe("USDC");
  expect(transactionUrl(MADE_UP, "0x01")).toBe("https://explorer.example/tx/0x01");
  expect(contractUrl(MADE_UP, dollar)).toBe(`https://explorer.example/address/${dollar}`);
});
