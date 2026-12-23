import { z } from "zod";

const DAY = 24 * 3_600_000;
const Day = z.iso.date();
const Moment = z.union([
  z.iso.datetime({ offset: true }),
  // Without seconds, as `minuteText` gives it.
  z.iso.datetime({ offset: true, precision: -1 }),
]);

/** Text in the tool's schema, Unix milliseconds in the code. `ofDay`: where in a day it points. */
const time = (ofDay: number) =>
  z.string().transform((given, context) => {
    if (Day.safeParse(given).success) return Date.parse(given) + ofDay;
    if (Moment.safeParse(given).success) return Date.parse(given);
    context.addIssue("Give a day like 2026-12-01 or a time like 2026-12-01T09:30:00Z");
    return z.NEVER;
  });

/** A period starts with the first moment of a day and ends after the last one. */
export const From = time(0);
export const To = time(DAY);

/** For the descriptions of the tools. */
export const TIMES =
  "Times are UTC. A day alone, like 2026-12-01, is the whole day: in `from` its start, in `to` its end.";

export const timeText = (at: number): string => new Date(at).toISOString();
/** For a long list: each character is there hundreds of times. */
export const dayText = (at: number): string => timeText(at).slice(0, 10);
export const minuteText = (at: number): string => `${timeText(at).slice(0, 16)}Z`;
export const timeTextOrNull = (at: number | null): string | null =>
  at === null ? null : timeText(at);
