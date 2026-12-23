import { expect, it } from "vitest";
import { type CalendarDay, monthly, timeOf } from "./capital.ts";
import { decimal } from "../common/decimal.ts";

const HOUR = 3_600_000;
/** The last day of 2026 in Jakarta, 7 hours ahead of UTC. */
const NEW_YEARS_EVE: CalendarDay = {
  day: "2026-12-31",
  from: Date.UTC(2026, 11, 30, 17),
  to: Date.UTC(2026, 11, 31, 17),
};

it("a day that is over is taken at its end where the person is, today as it is now", () => {
  const noon = NEW_YEARS_EVE.from + 12 * HOUR;
  expect(timeOf(NEW_YEARS_EVE, null, noon)).toBe(noon);
  expect(timeOf(NEW_YEARS_EVE, null, NEW_YEARS_EVE.to + HOUR)).toBe(NEW_YEARS_EVE.to - 1);
});

it("a record made during a day keeps its time when it is corrected later", () => {
  const noon = NEW_YEARS_EVE.from + 12 * HOUR;
  const old = { id: 1, day: "2026-12-31", at: noon, amounts: [] };
  // Saved again the same day, the amounts are of now.
  expect(timeOf(NEW_YEARS_EVE, old, noon + HOUR)).toBe(noon + HOUR);
  expect(timeOf(NEW_YEARS_EVE, old, NEW_YEARS_EVE.to + HOUR)).toBe(noon);
  // Moved from another day, it has no time of its own here.
  const moved = { ...old, day: "2026-12-30" };
  expect(timeOf(NEW_YEARS_EVE, moved, NEW_YEARS_EVE.to + HOUR)).toBe(NEW_YEARS_EVE.to - 1);
});

const aMonth = (first: string, last: string) =>
  monthly(decimal("900"), first, last)?.decimalPlaces(2).toFixed() ?? null;

it("a month is one of the calendar, however long, and a missed one counts", () => {
  expect(aMonth("2026-12-31", "2027-03-31")).toBe("300");
  expect(aMonth("2027-01-31", "2027-02-28")).toBe("900");
  // A whole month and 15 days of 31.
  expect(aMonth("2027-03-31", "2027-05-15")).toBe("606.52");
  expect(aMonth("2027-02-15", "2027-03-15")).toBe("900");
  expect(aMonth("2027-03-01", "2027-03-20")).toBeNull();
});
