import type { Portfolio } from "@stackwatch/contract/portfolio";
import { useQuery } from "@tanstack/react-query";
import { portfolioSumsQuery } from "../../api/portfolio.ts";
import { Allocation, type Part } from "../../ui/charts/Allocation.tsx";
import { Empty, Section } from "../../ui/Section.tsx";
import { assignSeries, SERIES_COUNT } from "../../ui/charts/series.ts";
import { ShareChart } from "../../ui/charts/ShareChart.tsx";
import { Loaded } from "../shared/Loaded.tsx";
import { Counting, StillCounting, usePeriod } from "./ValueHistory.tsx";

type Summary = NonNullable<Portfolio["portfolio"]>;
type AllocationsProps = Pick<Summary, "byAsset" | "otherAssets" | "byAccount" | "unpriced">;

/** The colour of each asset on "Overview". */
export function assetSeriesOf(byAsset: Summary["byAsset"]) {
  // Crumbs take no colour from what is large. Among the large the order is from A, as it comes.
  const large = new Set(
    byAsset
      .toSorted((a, b) => Number(b.valueUsd) - Number(a.valueUsd))
      .slice(0, SERIES_COUNT)
      .map(({ asset }) => asset),
  );
  return assignSeries(byAsset.map(({ asset }) => asset).filter((asset) => large.has(asset)));
}

const KINDS = {
  coins: "Coins",
  idle: "Idle stablecoins",
  deposits: "Stablecoins in deposits",
  debts: "Debts",
} as const;
const kindSeries = assignSeries(Object.keys(KINDS));

/** Coins, dollars and debts: one bar, the debts under it, and how it moved over the period. */
export function ByKind({ byKind }: Pick<Summary, "byKind">) {
  return (
    <Section title="By kind">
      {byKind.length === 0 ? (
        <NothingHeld />
      ) : (
        <Allocation
          label="Allocation by kind"
          parts={byKind.map(({ kind, valueUsd, share, stale }) => ({
            key: kind,
            label: KINDS[kind],
            value: valueUsd,
            share,
            series: kindSeries(kind),
            carried: stale,
          }))}
        />
      )}
      <KindsOverTime />
    </Section>
  );
}

/** Stacked from the bottom: the dollars, then the coins; what is owed below zero. */
const STACKED = ["deposits", "idle", "coins", "debts"] as const;

function KindsOverTime() {
  const period = usePeriod();
  const sums = useQuery(portfolioSumsQuery(period));
  return (
    <div className="mt-6">
      <h3 className="mb-1 font-medium text-ink-soft">Over the period</h3>
      <Loaded what="the kinds over time" query={sums}>
        {({ points }) => {
          const counted = points.flatMap(({ takenAt, kinds }) => {
            const shares = kinds && STACKED.map((kind) => kinds[kind]);
            // More owed than held has no shares to draw.
            return shares?.every((one) => one !== null) ? [{ at: takenAt, shares }] : [];
          });
          const counting = points.some(({ kinds }) => kinds === null);
          if (counted.length < 2 && counting) return <StillCounting />;
          return (
            <>
              <ShareChart
                label="Allocation by kind over time"
                parts={STACKED.map((kind) => ({
                  label: KINDS[kind],
                  series: kindSeries(kind),
                  loan: kind === "debts",
                }))}
                points={counted}
              />
              {counting && <Counting />}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

/** What the portfolio consists of, and where it is kept. */
export function Allocations({ byAsset, otherAssets, byAccount, unpriced }: AllocationsProps) {
  const assetSeries = assetSeriesOf(byAsset);
  const accountSeries = assignSeries([...new Set(byAccount.map(({ account }) => account.id))]);
  const assets: Part[] = byAsset.map(({ asset, valueUsd, share, stale }) => ({
    key: asset,
    label: valueUsd.startsWith("-") ? `${asset}, loan` : asset,
    value: valueUsd,
    share,
    series: assetSeries(asset),
    carried: stale,
  }));
  if (otherAssets)
    assets.push({
      // Not the name of a coin: they are in capitals.
      key: "other",
      label: `Other, ${otherAssets.count} assets`,
      value: otherAssets.valueUsd,
      share: otherAssets.share,
      series: "other",
      carried: otherAssets.stale,
    });
  return (
    <div className="mt-12 grid gap-x-12 gap-y-10 md:grid-cols-2">
      <Section title="By asset">
        {assets.length === 0 ? (
          <NothingHeld />
        ) : (
          <Allocation label="Allocation by asset" parts={assets} />
        )}
        {unpriced.length > 0 && (
          <p className="mt-3 text-caption text-ink-soft">
            No price, so not in the total: {unpriced.join(", ")}
          </p>
        )}
      </Section>
      <Section title="By place">
        {byAccount.length === 0 ? (
          <NothingHeld />
        ) : (
          <Allocation
            label="Allocation by place"
            parts={byAccount.map(({ account, loan, valueUsd, share, stale }) => ({
              key: `${account.id}${loan ? " loan" : ""}`,
              label: loan ? `${account.name}, loan` : account.name,
              value: valueUsd,
              share,
              series: loan ? "other" : accountSeries(account.id),
              carried: stale,
            }))}
          />
        )}
      </Section>
    </div>
  );
}

const NothingHeld = () => <Empty title="Nothing of value in the last snapshot" />;
