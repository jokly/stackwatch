import { describe, expect, it } from "vitest";
import { bucketsOf, marksOf } from "./bucket.ts";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** Sunday, Dec 20, 2026, 15:00 UTC. */
const NOW = Date.UTC(2026, 11, 20, 15);

describe("bucketsOf", () => {
  it("cuts a month into 30 days, today up to now", () => {
    const days = bucketsOf("1M", NOW, 0);
    expect(days).toHaveLength(30);
    expect(days[0]).toEqual({
      from: Date.UTC(2026, 10, 21),
      to: Date.UTC(2026, 10, 22),
      day: "2026-11-21",
    });
    expect(days.at(-1)).toEqual({ from: Date.UTC(2026, 11, 20), to: NOW, day: "2026-12-20" });
  });

  it("starts a week on Monday", () => {
    const weeks = bucketsOf("3M", NOW, 0);
    expect(weeks).toHaveLength(13);
    expect(weeks.at(-1)?.day).toBe("2026-12-14");
    expect(weeks.at(-2)).toEqual({
      from: Date.UTC(2026, 11, 7),
      to: Date.UTC(2026, 11, 14),
      day: "2026-12-07",
    });
  });

  it("takes months as the calendar has them, across a year", () => {
    const months = bucketsOf("1Y", NOW, 0).map(({ day }) => day);
    expect(months).toEqual([
      "2026-01-01",
      "2026-02-01",
      "2026-03-01",
      "2026-04-01",
      "2026-05-01",
      "2026-06-01",
      "2026-07-01",
      "2026-08-01",
      "2026-09-01",
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
    ]);
  });

  it("begins with the first data, also of all the time", () => {
    const since = Date.UTC(2026, 9, 31, 23);
    expect(bucketsOf("All", NOW, since).map(({ day }) => day)).toEqual([
      "2026-10-01",
      "2026-11-01",
      "2026-12-01",
    ]);
    expect(bucketsOf("1W", NOW, NOW - DAY).map(({ day }) => day)).toEqual([
      "2026-12-19",
      "2026-12-20",
    ]);
  });
});

describe("marksOf", () => {
  it("is the start, the last moment of each day, and the end", () => {
    expect(marksOf({ from: NOW - 2 * DAY, to: NOW })).toEqual([
      NOW - 2 * DAY,
      Date.UTC(2026, 11, 19) - 1,
      Date.UTC(2026, 11, 20) - 1,
      NOW,
    ]);
  });

  it("goes by the week past 90 days, each up to its Sunday", () => {
    const marks = marksOf({ from: NOW - 91 * DAY, to: NOW });
    expect(marks.slice(0, 2)).toEqual([NOW - 91 * DAY, Date.UTC(2026, 8, 21) - 1]);
    // The current week has not ended.
    expect(marks.slice(-2)).toEqual([Date.UTC(2026, 11, 14) - 1, NOW]);
    expect(marks).toHaveLength(15);
    expect(marksOf({ from: NOW - 90 * DAY, to: NOW })).toHaveLength(92);
  });
});
