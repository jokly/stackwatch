import type { HistoryPeriod } from "@stackwatch/contract/portfolio";
import { useQuery } from "@tanstack/react-query";
import { stableIncomeQuery } from "../../api/stables.ts";
import { money, moneyChange } from "../../format.ts";
import { BarChart } from "../../ui/charts/BarChart.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { Section } from "../../ui/Section.tsx";
import { Loaded } from "../shared/Loaded.tsx";

const TITLES = { day: "Income by day", week: "Income by week", month: "Income by month" };

/** What the deposits brought each day, week or month of the period of the screen. */
export function IncomeBars({ period }: { period: HistoryPeriod }) {
  const income = useQuery(stableIncomeQuery(period));
  const unit = income.data?.income?.unit ?? "day";
  return (
    <Section
      className="mt-12"
      title={TITLES[unit]}
      hint={
        <Hint about="income by day">
          Each bar by itself: a short one tells too, and a protocol may lose a little on a day. So
          the bars may add up to a little more or less than the income above, which leaves out
          deposits of under 7 days.
        </Hint>
      }
    >
      <Loaded what="the income by day" query={income}>
        {({ income: found }) =>
          found && (
            <>
              <BarChart
                label="Stablecoin income"
                unit={found.unit}
                bars={found.bars.map(({ day, usd, paidUsd, grownUsd }) => ({
                  day,
                  value: usd,
                  text: usd === null ? "Not known" : moneyChange(usd),
                  detail:
                    usd === null
                      ? undefined
                      : `Exchanges ${money(paidUsd)} · Protocols ${moneyChange(grownUsd)}`,
                }))}
              />
              {found.untold.length > 0 && (
                <p className="mt-2 text-caption text-ink-soft">
                  Without what cannot be told yet: {found.untold.join(", ")}
                </p>
              )}
            </>
          )
        }
      </Loaded>
    </Section>
  );
}
