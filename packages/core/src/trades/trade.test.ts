import { expect, it } from "vitest";
import { decimal } from "../common/decimal.ts";
import { tradeValue } from "./trade.ts";

it("a trade is worth its quantity by its price, without the fee", () => {
  const value = tradeValue({
    asset: "BTC",
    side: "buy",
    qty: decimal("0.0184"),
    priceUsd: decimal("103870"),
    quoteAsset: "USDT",
    feeQty: decimal("0.0004"),
    feeAsset: "BTC",
    feeUsd: decimal("41.548"),
    at: 0,
  });
  expect(value.toFixed()).toBe("1911.208");
});
