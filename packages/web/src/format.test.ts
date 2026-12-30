import { expect, it } from "vitest";
import {
  ago,
  axisChange,
  axisMoney,
  axisPrice,
  dateTime,
  hideAmounts,
  money,
  moneyChange,
  percentChange,
  price,
  quantity,
  share,
  shortAddress,
  until,
} from "./format.ts";

it("writes a loan with a minus before the dollar", () => {
  expect(money("48217.364")).toBe("$48,217.36");
  expect(money("-2000")).toBe("−$2,000.00");
});

it("rounds the text as it is, not through a JS number", () => {
  expect(money("90071992547409931.23")).toBe("$90,071,992,547,409,931.23");
  // As a JS number 1.005 is a little less than that: it would be $1.00.
  expect(money("1.005")).toBe("$1.01");
  expect(moneyChange("-1.005")).toBe("−$1.01");
});

it("does not show a small amount as a zero", () => {
  expect(money("0.004")).toBe("<$0.01");
  // As a JS number this is 0.005 and would round up.
  expect(money("0.0049999999999999999999")).toBe("<$0.01");
  expect(share("0.0004")).toBe("<0.1%");
  expect(money("0")).toBe("$0.00");
});

it("keeps the digits that matter in a price", () => {
  expect(price("104312.5")).toBe("$104,312.50");
  expect(price("3.45123")).toBe("$3.4512");
  expect(price("1")).toBe("$1.00");
  expect(price("0.99984")).toBe("$0.9998");
  expect(price("0.99999")).toBe("$1.00");
  expect(price("0.5")).toBe("$0.50");
  expect(price("0.000012341")).toBe("$0.00001234");
  expect(price("-0.000012341")).toBe("−$0.00001234");
});

it("keeps fewer decimals in a larger quantity", () => {
  expect(quantity("0.21840001")).toBe("0.21840001");
  expect(quantity("3.10074511")).toBe("3.1007");
  expect(quantity("12400.504")).toBe("12,400.5");
});

it("gives a change a sign unless it rounds to zero", () => {
  expect(moneyChange("312.2")).toBe("+$312.20");
  expect(percentChange("-0.0846")).toBe("−8.46%");
  expect(moneyChange("-0.001")).toBe("$0.00");
});

it("gives the labels of an axis the decimals its step needs", () => {
  const halves = axisMoney(500, 52_000);
  expect([halves(51_500), halves(52_000)]).toEqual(["$51.5K", "$52.0K"]);
  expect(axisMoney(10_000, 60_000)(50_000)).toBe("$50K");
  expect(axisMoney(200, 1000)(800)).toBe("$800");
  expect(axisMoney(50_000, 1_300_000)(1_250_000)).toBe("$1.25M");
  expect([100, 102.5].map(axisPrice(2.5, 118))).toEqual(["$100.0", "$102.5"]);
});

it("writes the time on a 24-hour clock", () => {
  expect(dateTime(Date.UTC(2026, 11, 15, 0, 5))).toBe("Dec 15, 2026, 00:05");
});

it("counts how long ago in the largest whole unit", () => {
  const now = Date.UTC(2026, 11, 15, 14, 28);
  expect(ago(now - 59_000, now)).toBe("just now");
  expect(ago(now - 23 * 60_000, now)).toBe("23 min ago");
  expect(ago(now - 119 * 60_000, now)).toBe("1 h ago");
  expect(ago(now - 50 * 60 * 60_000, now)).toBe("2 d ago");
});

it("counts the whole days that are left", () => {
  const now = Date.UTC(2026, 11, 15, 14, 28);
  const hours = (count: number) => until(now + count * 3_600_000, now);
  expect([hours(23), hours(47), hours(48)]).toEqual([
    "in less than a day",
    "in 1 day",
    "in 2 days",
  ]);
});

it("shortens an address to its ends", () => {
  expect(shortAddress("0x1111222233334444555566667777888899990000")).toBe("0x1111…0000");
});

it("gives an axis of changes signs and the decimals its step needs", () => {
  expect([0.05, 0, -0.1].map(axisChange(0.05))).toEqual(["+5%", "0%", "−10%"]);
  expect(axisChange(0.005)(-0.005)).toBe("−0.5%");
});

it("hides the labels of amounts in the private mode, not of prices", () => {
  hideAmounts(true);
  const labels = [axisMoney(200, 1000)(800), axisPrice(0.000002, 0.00002)(0.000012)];
  hideAmounts(false);
  expect(labels).toEqual(["", "$0.000012"]);
});
