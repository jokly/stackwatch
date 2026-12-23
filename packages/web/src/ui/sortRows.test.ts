import { expect, it } from "vitest";
import { sortRows, type SortValue } from "./sortRows.ts";

const up = (values: SortValue[], text = false) =>
  sortRows(values, (value) => value, { direction: "asc", text });

it("sorts amounts by size, though they are text", () => {
  expect(up(["100", "-40", null, "9", "10.5"])).toEqual(["-40", "9", "10.5", "100", null]);
});

it("sorts numbers by size in a text column too", () => {
  expect(up([100, 9, 10], true)).toEqual([9, 10, 100]);
});

it("sorts words from A, also in a column that does not say it is text", () => {
  expect(up(["Sell", "Buy", "Deposit"])).toEqual(["Buy", "Deposit", "Sell"]);
  expect(up(["1INCH", "0G", "Bitcoin"], true)).toEqual(["0G", "1INCH", "Bitcoin"]);
});
