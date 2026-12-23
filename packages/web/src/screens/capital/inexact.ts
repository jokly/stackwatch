import type { CapitalRecord } from "../../api/capital.ts";
import { calendarDay, dateTime } from "../../format.ts";

const list = (names: string[]) => names.join(", ");

/** Why the numbers of a record may be wrong, a sentence for each reason. */
export function whyInexact({ snapshot, change }: CapitalRecord): string[] {
  const doubts = change?.doubts;
  const before = doubts?.before;
  const found: [boolean | undefined, string][] = [
    [
      snapshot.old,
      `There was no snapshot that day: crypto is as of ${dateTime(snapshot.takenAt)}.`,
    ],
    [
      snapshot.partial,
      "A source did not answer that day: a part of the crypto is missing or from an earlier snapshot.",
    ],
    [
      doubts?.tradesLoading,
      "The trades up to this day are not loaded yet: Coins and Saved will change.",
    ],
  ];
  return [
    ...found.flatMap(([is, reason]) => (is ? [reason] : [])),
    ...(before?.old
      ? [
          `Crypto of the record before is as of ${dateTime(before.takenAt)}: what happened between then and ${calendarDay(before.day)} is counted here.`,
        ]
      : []),
    ...(before?.partial
      ? [
          `A source did not answer for the record before, ${calendarDay(before.day)}: what it missed is counted here, so Coins, Stables and Saved may be wrong.`,
        ]
      : []),
    ...(doubts?.notEntered ?? []).map(
      ({ account, day, looks }) =>
        `${account} is not written down on ${calendarDay(day)}, so all of it looks ${looks}. Enter it there, 0 if there was nothing.`,
    ),
    ...about(
      doubts?.unpriced,
      (names) =>
        `No price on one of the two dates: ${names}. It is not in the capital then.${change?.coinsUsd === null ? ` What your coins brought is not known without it.` : ""}`,
    ),
    ...about(
      doubts?.differing,
      (names) => `Quantities differ from the trades: ${names}. Coins and Saved are off by that.`,
    ),
    ...about(
      doubts?.untold,
      (names) => `Stables is without ${names}: that income is not known yet.`,
    ),
    ...about(
      doubts?.appeared,
      (names) =>
        `New in the snapshots since the record before: ${names}. Money that was already there looks saved, money you moved there from another place does not.`,
    ),
    ...about(
      doubts?.gone,
      (names) =>
        `Gone from the snapshots since the record before: ${names}. Money that is still there looks spent, money you moved to another place does not.`,
    ),
  ];
}

const about = (names: string[] | undefined, say: (names: string) => string): string[] =>
  names && names.length > 0 ? [say(list(names))] : [];
