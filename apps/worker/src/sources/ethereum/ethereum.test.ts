import { expect, it } from "vitest";
import { askedFor, bybitAnswers, rateOf } from "../../../test/bybit/fake.ts";
import { ethereum } from "./ethereum.ts";

// Not through the Worker: the body of its request cannot be read from outside.
it("asks what one share is worth, and by the digits of the coin it is in", async () => {
  const contract = `0x${"7".repeat(40)}`;
  // 1.05 of a coin with 6 digits after the point.
  bybitAnswers({
    ethereum: { ...rateOf("1"), result: `0x${(1_050_000).toString(16).padStart(64, "0")}` },
  });
  const rate = await ethereum().rate({ contract, decimals: 18, paidDecimals: 6 });
  expect(rate.toFixed()).toBe("1.05");
  expect(await askedFor("ethereum")[0]?.json()).toEqual({
    jsonrpc: "2.0",
    id: 1,
    method: "eth_call",
    params: [
      {
        to: contract,
        // 10^18.
        data: "0x07a2d13a0000000000000000000000000000000000000000000000000de0b6b3a7640000",
      },
      "latest",
    ],
  });
});
