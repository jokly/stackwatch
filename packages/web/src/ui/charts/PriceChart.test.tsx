import type { UTCTimestamp } from "lightweight-charts";
import { expect, it } from "vitest";
import { markersOf } from "./PriceChart.tsx";

const trade = (id: number, side: "buy" | "sell") => ({ id, side, at: id, qty: "1", priceUsd: "1" });

it("marks buys with a B under the price and sells with an S over it, with their number", () => {
  const points = [
    { at: 1000, trades: [trade(1, "buy")] },
    { at: 2000, trades: [] },
    { at: 3000, trades: [trade(2, "buy"), trade(3, "sell"), trade(4, "buy"), trade(5, "buy")] },
  ];
  const marks = markersOf(points, ({ at }) => (at / 1000) as UTCTimestamp, {
    buy: "green",
    sell: "red",
  });
  const buy = { color: "green", position: "belowBar", shape: "arrowUp" };
  expect(marks).toEqual([
    { time: 1, text: "B", ...buy },
    { time: 3, text: "B 3", ...buy },
    { time: 3, text: "S", color: "red", position: "aboveBar", shape: "arrowDown" },
  ]);
});
