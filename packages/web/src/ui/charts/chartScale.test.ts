import { expect, it } from "vitest";
import { levelsOf, runsOf, scaleOf, type ValuePoint } from "./chartScale.ts";

const HOUR = 60 * 60_000;
const START = Date.UTC(2026, 11, 8, 14, 5);
const BOX = { left: 0, right: 1000, top: 0, bottom: 200 };
const hourly = (values: number[]): ValuePoint[] =>
  values.map((value, i) => ({ at: START + i * HOUR, value: String(value) }));

it("splits the line at a partial stretch without a gap", () => {
  const points = hourly([1, 2, 3, 4, 5, 6]).map((point, i) => ({
    ...point,
    partial: i === 2 || i === 3,
  }));
  expect(runsOf(points)).toEqual([
    { from: 0, to: 1, partial: false },
    { from: 1, to: 3, partial: true },
    { from: 3, to: 5, partial: false },
  ]);
});

it("shows that a period starts in a partial stretch", () => {
  const [first, ...rest] = hourly([1, 2, 3]);
  if (!first) throw new Error("no points");
  expect(runsOf([{ ...first, partial: true }, ...rest])).toEqual([
    { from: 0, to: 1, partial: true },
    { from: 1, to: 2, partial: false },
  ]);
});

it("draws a value that never changes through the middle", () => {
  const { y } = scaleOf(hourly([500, 500, 500]), BOX);
  expect(y("500")).toBe(100);
});

it("draws a portfolio of zero", () => {
  const { y } = scaleOf(hourly([0, 0]), BOX);
  expect(y("0")).toBe(100);
});

it("puts bars of nothing on a zero line in the middle, from zero up to the top otherwise", () => {
  const box = { top: 0, bottom: 100 };
  expect(levelsOf([0, 0], box, { zero: true }).y(0)).toBe(50);
  const { y } = levelsOf([0, 10], box, { zero: true });
  expect(y(0)).toBe(100);
  expect(y(10)).toBeLessThan(10);
});

it("names each day once on a week of snapshots", () => {
  const week = hourly(Array.from({ length: 168 }, (_, i) => 100 + i));
  const { times } = scaleOf(week, { ...BOX, right: 2000 });
  expect(times.map((tick) => tick.label)).toEqual([
    "Dec 9",
    "Dec 10",
    "Dec 11",
    "Dec 12",
    "Dec 13",
    "Dec 14",
    "Dec 15",
  ]);
});
