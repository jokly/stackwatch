import {
  HistoryPeriod,
  type PortfolioPerformance,
  type PortfolioSums,
} from "@stackwatch/contract/portfolio";
import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import {
  portfolioHistoryQuery,
  portfolioPerformanceQuery,
  portfolioSumsQuery,
} from "../../api/portfolio.ts";
import { moneyChange } from "../../format.ts";
import type { ValuePoint } from "../../ui/charts/chartScale.ts";
import { Hint } from "../../ui/Hint.tsx";
import { LineChart } from "../../ui/charts/LineChart.tsx";
import { Empty } from "../../ui/Section.tsx";
import { Segmented } from "../../ui/Segmented.tsx";
import { ValueChart } from "../../ui/charts/ValueChart.tsx";
import { Loaded } from "../shared/Loaded.tsx";

const route = getRouteApi("/app/");

export const DEFAULT: HistoryPeriod = "1W";
const PERIODS = HistoryPeriod.options.map((period) => ({ value: period, label: period }));
const CHARTS = [
  { value: "value", label: "Value" },
  { value: "pnl", label: "PnL" },
  { value: "performance", label: "Performance" },
] as const;
type Chart = (typeof CHARTS)[number]["value"];

/** The period of the charts of "Overview", in the address. */
export function usePeriod() {
  const { period = DEFAULT } = route.useSearch();
  return period;
}

/** The line of the value, of the PnL or of the growth, which and its period in the address. */
export function ValueHistory() {
  const { chart } = route.useSearch();
  const period = usePeriod();
  const navigate = route.useNavigate();
  const history = useQuery(portfolioHistoryQuery(period));
  const sums = useQuery(portfolioSumsQuery(period));
  const performance = useQuery({
    ...portfolioPerformanceQuery(period),
    enabled: chart === "performance",
  });

  /** In place of the old one: "Back" leaves the screen and does not go through every choice. */
  const choose = (search: { period?: HistoryPeriod; chart?: Chart }) =>
    void navigate({
      search: (before) => {
        const after = { ...before, ...search };
        return {
          period: after.period === DEFAULT ? undefined : after.period,
          chart: after.chart === "value" ? undefined : after.chart,
        };
      },
      replace: true,
      resetScroll: false,
    });

  return (
    <>
      <div className="mt-10 mb-3 flex items-center gap-1">
        <Segmented
          label="Chart"
          options={CHARTS}
          value={chart ?? "value"}
          onChange={(value) => choose({ chart: value })}
        />
        {chart === "pnl" && (
          <Hint about="the PnL chart">
            The total PnL at each snapshot, as “Total PnL” above: realized and unrealized together.
            Deposits and withdrawals do not move it.
          </Hint>
        )}
        {chart === "performance" && (
          <Hint about="the performance chart">
            How much the portfolio has grown by itself since the start of the period, next to the
            price of BTC and ETH. Money put in or taken out does not move the lines. Coins are the
            coins alone, without stablecoins. A coin that comes or goes without a trade written down
            does move them, as it does “Earned”.
          </Hint>
        )}
      </div>
      {chart === "performance" ? (
        <Loaded what="the performance" query={performance}>
          {(data) => <Performance {...data} />}
        </Loaded>
      ) : chart === "pnl" ? (
        <Loaded what="the PnL" query={sums}>
          {(data) => <PnlLine points={data.points} />}
        </Loaded>
      ) : (
        <Loaded what="the chart" query={history}>
          {(data) => (
            <ValueChart
              label="Portfolio value"
              points={data.points.map(({ takenAt, totalUsd, status }) => ({
                at: takenAt,
                value: totalUsd,
                partial: status === "partial",
              }))}
            />
          )}
        </Loaded>
      )}
      <Segmented
        label="Period"
        options={PERIODS}
        value={period}
        onChange={(value) => choose({ period: value })}
        className="mt-3"
      />
    </>
  );
}

function PnlLine({ points }: Pick<PortfolioSums, "points">) {
  const line = points.flatMap(({ takenAt, status, pnl }): ValuePoint[] =>
    pnl?.totalUsd
      ? [
          {
            at: takenAt,
            value: pnl.totalUsd,
            partial: status === "partial",
            detail: `Realized ${moneyChange(pnl.realizedUsd ?? "0")} · Unrealized ${moneyChange(pnl.unrealizedUsd ?? "0")}`,
          },
        ]
      : [],
  );
  const counting = points.some(({ pnl }) => pnl === null);
  if (line.length < 2 && counting) return <StillCounting />;
  if (line.length < 2 && points.length >= 2) {
    return (
      <Empty title="No PnL in this period">
        It is of the coins bought, at their prices: a coin without a price leaves a gap.
      </Empty>
    );
  }
  return (
    <>
      <ValueChart label="Total PnL" points={line} signed />
      {counting && <Counting />}
    </>
  );
}

/** The colours stay the same whatever is held; those of the coins are as in "By kind". */
const LINES = [
  { label: "Portfolio", colour: "ink", measured: true },
  { label: "Coins", colour: 1, measured: true },
  { label: "BTC", colour: 2 },
  { label: "ETH", colour: 4 },
] as const;
const GROWING = ["portfolio", "coins"] as const;

function Performance({ points, counting, untold }: PortfolioPerformance) {
  const isKnown = points.some(({ portfolio, coins }) => portfolio !== null || coins !== null);
  if (counting && (points.length < 2 || !isKnown)) return <StillCounting />;
  const last = points.at(-1);
  // Coins that were never held are no question.
  const isLastUnknown =
    last?.portfolio === null ||
    (last?.coins === null && points.some(({ coins }) => coins !== null));
  const untoldPrices = [
    ...(last?.btc === null ? ["BTC"] : []),
    ...(last?.eth === null ? ["ETH"] : []),
  ];
  return (
    <>
      <LineChart
        label="Performance"
        lines={LINES}
        points={points.map(({ takenAt, status, portfolio, coins, btc, eth, breaks }) => ({
          at: takenAt,
          values: [portfolio, coins, btc, eth],
          partial: status === "partial",
          breaks: breaks.map((name) => GROWING.indexOf(name)),
        }))}
      />
      {(points.some(({ breaks }) => breaks.length > 0) || isLastUnknown) && (
        <p className="mt-2 text-caption text-ink-soft">
          {isLastUnknown ? "A dash or a gap" : "A gap"} in a line: what was earned then is not
          known, as when a coin has lost its price.
        </p>
      )}
      {!counting && untoldPrices.length > 0 && (
        <p className="mt-2 text-caption text-ink-soft">
          No price of {untoldPrices.join(" and ")} with the latest snapshot: Bybit did not tell it.
        </p>
      )}
      {untold.length > 0 && (
        <p className="mt-2 text-caption text-ink-soft">
          The portfolio is without what cannot be told yet: {untold.join(", ")}
        </p>
      )}
      {counting && <Counting />}
    </>
  );
}

export const StillCounting = () => (
  <Empty title="Still being counted">
    The charts count each snapshot after it is taken, a part every hour.
  </Empty>
);

export const Counting = () => (
  <p className="mt-2 text-caption text-ink-soft">
    The latest snapshots are still being counted: the chart fills in within the hour.
  </p>
);
