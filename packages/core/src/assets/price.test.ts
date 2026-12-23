import { describe, expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import { marketPrice, tokenOf } from "./price.ts";

const DAY = 24 * 3_600_000;
const NOW = Date.UTC(2026, 11, 18);

describe("tokenOf", () => {
  it("takes the first chain with a contract", () => {
    const token = tokenOf([
      { chain: "ethereum", contract: "" },
      { chain: "solana", contract: "ELMAK111111111111111111111111111111111111111" },
    ]);
    expect(token).toEqual({
      chain: "solana",
      contract: "ELMAK111111111111111111111111111111111111111",
    });
  });

  it("is null without one, or with one that is more than letters and digits", () => {
    expect(tokenOf([])).toBeNull();
    expect(tokenOf([{ chain: "ethereum", contract: "0x2::sui::SUI" }])).toBeNull();
  });
});

describe("marketPrice", () => {
  const priceUsd = decimal("0.000109");

  it("is the market's up to 30 days old", () => {
    expect(marketPrice({ priceUsd, at: NOW - 30 * DAY }, NOW).toFixed()).toBe("0.000109");
  });

  it("is zero when older, or when the market does not know the token", () => {
    expect(marketPrice({ priceUsd, at: NOW - 30 * DAY - 1 }, NOW).toFixed()).toBe("0");
    expect(marketPrice(undefined, NOW).toFixed()).toBe("0");
  });
});
