import { expect, it } from "vitest";
import { decimal, isClose } from "./decimal.ts";

it("division keeps 18 digits and rounds the last one", () => {
  expect(decimal("2").div(decimal("3")).toFixed()).toBe("0.666666666666666667");
});

it("is written without an exponent, in JSON too", () => {
  expect(JSON.stringify(decimal("1e-10"))).toBe('"0.0000000001"');
});

it("is close up to 5% of the other, either way", () => {
  const close = ["94.99", "95", "105", "105.01"].filter((one) =>
    isClose(decimal(one), decimal("100")),
  );
  expect(close).toEqual(["95", "105"]);
});

it.each(["", "n/a", "NaN", "Infinity", "0x10", "1_000", "1,5"])(
  "refuses %j, so that it never gets into a sum",
  (text) => {
    expect(() => decimal(text)).toThrow("Not a decimal number");
  },
);
