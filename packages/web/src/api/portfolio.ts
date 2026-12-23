import {
  type HistoryPeriod,
  Portfolio,
  PortfolioHistory,
  PortfolioPerformance,
  PortfolioSums,
} from "@stackwatch/contract/portfolio";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { ALL_TIME } from "./allTime.ts";
import { get } from "./client.ts";

export const portfolioQuery = queryOptions({
  queryKey: ["portfolio"],
  queryFn: () => get("portfolio", Portfolio),
});

/** The line of the period before stays until the new one comes. */
export const portfolioHistoryQuery = (period: HistoryPeriod) =>
  queryOptions({
    queryKey: ["portfolio", "history", period],
    queryFn: () => get("portfolio/history", PortfolioHistory, { period }),
    placeholderData: keepPreviousData,
  });

/** The PnL and the kinds at the points of the line; the ones of the period before stay meanwhile. */
export const portfolioSumsQuery = (period: HistoryPeriod) =>
  queryOptions({
    queryKey: ["portfolio", "sums", period],
    queryFn: () => get("portfolio/sums", PortfolioSums, { period }),
    placeholderData: keepPreviousData,
  });

const MINUTES_5 = 5 * 60_000;

/**
 * The growth against BTC and ETH, asked for only while it is shown. "All" reads the whole history: as
 * `stablesQuery("All")`, once an hour and on "Refresh".
 */
export const portfolioPerformanceQuery = (period: HistoryPeriod) =>
  queryOptions({
    queryKey: ["portfolio", "performance", period],
    queryFn: () => get("portfolio/performance", PortfolioPerformance, { period }),
    placeholderData: keepPreviousData,
    // One that is still to fill in is asked for as often as the rest.
    refetchInterval: ({ state }) =>
      period === "All" && !state.data?.counting ? ALL_TIME.refetchInterval : MINUTES_5,
    staleTime: ({ state }) => (period === "All" && !state.data?.counting ? ALL_TIME.staleTime : 0),
  });
