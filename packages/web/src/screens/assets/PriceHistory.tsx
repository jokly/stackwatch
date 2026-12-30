import { HistoryPeriod } from "@stackwatch/contract/portfolio";
import { useQuery } from "@tanstack/react-query";
import { CatchBoundary, getRouteApi } from "@tanstack/react-router";
import { lazy, Suspense } from "react";
import { assetPricesQuery } from "../../api/assets.ts";
import { barName } from "../../ui/charts/BarChart.tsx";
import type { PriceUnit } from "../../ui/charts/PriceChart.tsx";
import { Button } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Empty, Section, Skeleton } from "../../ui/Section.tsx";
import { Segmented } from "../../ui/Segmented.tsx";
import { Loaded } from "../shared/Loaded.tsx";

/** A chunk of its own: only this screen needs the library in it. */
const PriceChart = lazy(async () => {
  const { PriceChart: chart } = await import("../../ui/charts/PriceChart.tsx");
  return { default: chart };
});

const route = getRouteApi("/app/assets/coin/$asset");

const DEFAULT: HistoryPeriod = "3M";
const PERIODS = HistoryPeriod.options.map((period) => ({ value: period, label: period }));
const UNITS: Record<HistoryPeriod, PriceUnit> = {
  "1W": "time",
  "1M": "time",
  "3M": "day",
  "1Y": "day",
  All: "week",
};

/** The price of a coin with what was bought and sold on it, the period in the address. */
export function PriceHistory({ asset }: { asset: string }) {
  const { period = DEFAULT } = route.useSearch();
  const navigate = route.useNavigate();
  const prices = useQuery(assetPricesQuery(asset, period));
  return (
    <Section title="Price" className="mt-12">
      <Loaded what="the prices" query={prices} keep height="h-70">
        {({ points, lastDay, period: of }) =>
          points.length === 0 ? (
            <Empty title="No price history">
              Neither Bybit nor DefiLlama has prices of {asset} for this period.
            </Empty>
          ) : (
            <CatchBoundary getResetKey={() => period} errorComponent={NotDrawn}>
              {lastDay !== null && (
                <p className="mb-3 text-ink-soft">
                  Last price on Bybit: {barName("month", lastDay)}
                </p>
              )}
              <Suspense fallback={<Skeleton className="h-70 w-full" />}>
                <PriceChart label={`Price of ${asset}`} points={points} unit={UNITS[of]} />
              </Suspense>
            </CatchBoundary>
          )
        }
      </Loaded>
      <Segmented
        label="Period"
        options={PERIODS}
        value={period}
        // In place of the old one: "Back" leaves the screen and does not go through every choice.
        onChange={(chosen) =>
          void navigate({
            search: { period: chosen === DEFAULT ? undefined : chosen },
            replace: true,
            resetScroll: false,
          })
        }
        className="mt-3"
      />
    </Section>
  );
}

/** Most often a deploy has taken away the chunk that an old tab asks for. */
const NotDrawn = () => (
  <Notice
    tone="error"
    title="Could not draw the chart"
    action={
      <Button size="sm" onClick={() => window.location.reload()}>
        Reload
      </Button>
    }
  >
    The app may have been updated: reload the page.
  </Notice>
);
