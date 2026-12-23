import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { LineChart, type LinePoint } from "./LineChart.tsx";

const LINES = [
  { label: "Portfolio", colour: "ink", measured: true },
  { label: "BTC", colour: 2 },
] as const;
const point = (day: number, values: (string | null)[], more: Partial<LinePoint> = {}) => ({
  at: Date.UTC(2026, 11, day),
  values,
  ...more,
});
/** Of each line, the last one drawn first: how many places each of its paths goes through. */
const drawn = (points: LinePoint[]) => {
  const { container } = render(<LineChart label="Performance" lines={LINES} points={points} />);
  const of = (colour: string) =>
    [...container.querySelectorAll(`svg[role=slider] g.${colour} > path`)].map((path) => ({
      through: path.getAttribute("d")?.split(/[ML]/).slice(1).length,
      dotted: path.hasAttribute("stroke-dasharray"),
    }));
  return { portfolio: of("stroke-ink"), btc: of("stroke-series-2") };
};

it("goes past a point that is not known, and has a gap only where the line starts anew", () => {
  expect(
    drawn([
      point(1, ["0", "0"]),
      point(2, [null, "0.01"]),
      point(3, ["0.02", "0.02"]),
      point(4, ["0.02", "0.03"], { breaks: [0] }),
      point(5, ["0.05", "0.01"]),
    ]),
  ).toEqual({
    portfolio: [
      { through: 2, dotted: false },
      { through: 2, dotted: false },
    ],
    btc: [{ through: 5, dotted: false }],
  });
});

it("is dotted where a part was carried over, but not the price of BTC", () => {
  expect(
    drawn([
      point(1, ["0", "0"]),
      point(2, ["0.01", "0.01"], { partial: true }),
      point(3, ["0.02", "0.02"]),
    ]),
  ).toEqual({
    portfolio: [
      { through: 2, dotted: true },
      { through: 2, dotted: false },
    ],
    btc: [{ through: 3, dotted: false }],
  });
});

it("keeps the names at the ends apart and within the plot", () => {
  const colours = ["ink", 1, 2, 4] as const;
  const placesOf = (...ends: string[]) => {
    const { container } = render(
      <LineChart
        label="Performance"
        lines={colours.map((colour, i) => ({ label: `line ${i}`, colour }))}
        points={[point(1, ["0", "0", "0", "0"]), point(5, ends)]}
      />,
    );
    return [...container.querySelectorAll("svg[role=slider] > text")]
      .filter((text) => text.textContent.startsWith("line"))
      .map((text) => Number(text.getAttribute("y")));
  };
  for (const ends of [
    ["0.1", "0.1", "-0.1", "-0.1"],
    ["-0.1", "-0.1", "-0.1", "-0.1"],
    ["0.1", "0.1", "0.1", "0.1"],
  ]) {
    const places = placesOf(...ends);
    expect(places).toHaveLength(4);
    // The plot is from 12 to 252.
    expect(Math.min(...places)).toBeGreaterThanOrEqual(12);
    expect(Math.max(...places)).toBeLessThanOrEqual(252);
    const gaps = places.slice(1).map((place, i) => place - (places[i] ?? 0));
    expect(Math.min(...gaps)).toBeGreaterThan(15.5);
  }
});
