import type { Portfolio } from "@stackwatch/contract/portfolio";
import { Hint } from "../../ui/Hint.tsx";
import { Change } from "../../ui/Money.tsx";
import { Stat } from "../../ui/Section.tsx";
import { WRITE_TRANSFERS } from "../shared/advice.ts";

type Periods = NonNullable<Portfolio["portfolio"]>["earned"];
type Doubts = NonNullable<Periods["24h"]>["doubts"];

const PERIODS = [
  { period: "24h", label: "Earned 24h", length: "24 hours" },
  { period: "7d", label: "Earned 7d", length: "7 days" },
  { period: "30d", label: "Earned 30d", length: "30 days" },
] as const;

const EXPLAINED = [
  "What your coins and stablecoin deposits have brought, and its percent of the portfolio at the start. Not counted: money put in or taken out, coins without trades or rewards, interest on loans. Interest from an exchange may come a day or two late.",
  WRITE_TRANSFERS,
];

/** Why a number may be wrong, a sentence for each reason. */
function whyInexact(doubts: Doubts): string[] {
  const { startPartial, tradesLoading, interestLate, unpriced, differing, untold } = doubts;
  const found: [boolean, string][] = [
    [
      startPartial,
      "A source did not answer for the snapshot this is counted from: a part of it was missing or older.",
    ],
    [tradesLoading, "The trades are not all loaded yet: this number will change."],
    [
      interestLate,
      "An exchange pays interest once a day, and not all of it is in this number yet.",
    ],
    [unpriced.length > 0, `No price at the start or now: ${unpriced.join(", ")}.`],
    [
      differing.length > 0,
      `Quantities differ from the trades: ${differing.join(", ")}. What they brought is inexact.`,
    ],
    [untold.length > 0, `The income is not known yet: ${untold.join(", ")}.`],
  ];
  return found.flatMap(([is, reason]) => (is ? [reason] : []));
}

/** What the money has brought, not how the total above has moved. */
export function Earned({ earned }: { earned: Periods }) {
  return (
    <div className="grid grid-cols-3 gap-x-4 sm:flex sm:gap-x-12">
      {PERIODS.map(({ period, label, length }, i) => {
        const over = earned[period];
        const reasons = over ? whyInexact(over.doubts) : [];
        // One mark at a label, there is no room for two on a phone: the first one explains them all.
        const texts = i === 0 ? [...reasons, ...EXPLAINED] : reasons;
        return (
          <Stat
            key={period}
            label={label}
            hint={
              texts.length > 0 && (
                <Hint about={`what was earned in ${length}`} warn={reasons.length > 0}>
                  <ul className="flex flex-col gap-1.5">
                    {texts.map((text) => (
                      <li key={text}>{text}</li>
                    ))}
                  </ul>
                </Hint>
              )
            }
            note={
              over === null ? (
                "No data"
              ) : over.usd === null ? (
                "Not known"
              ) : (
                <Change value={over.ratio} as="percent" />
              )
            }
          >
            <Change value={over?.usd ?? null} />
          </Stat>
        );
      })}
    </div>
  );
}
