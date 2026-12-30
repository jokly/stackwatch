import { AssetDetail, AssetPrices, Assets } from "@stackwatch/contract/assets";
import type { HistoryPeriod } from "@stackwatch/contract/portfolio";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { get } from "./client.ts";

export const assetsQuery = queryOptions({
  queryKey: ["assets"],
  queryFn: () => get("assets", Assets),
});

/** One coin: its numbers and where it lies. */
export const assetQuery = (asset: string) =>
  queryOptions({
    queryKey: ["assets", asset],
    queryFn: () => get(`assets/${encodeURIComponent(asset)}`, AssetDetail),
  });

/** How its price moved, asked of the exchange. The line of the period before stays meanwhile. */
export const assetPricesQuery = (asset: string, period: HistoryPeriod) =>
  queryOptions({
    queryKey: ["assets", asset, "prices", period],
    // With its period: while the next one loads, the points are still of this one.
    queryFn: async () => ({
      period,
      ...(await get(`assets/${encodeURIComponent(asset)}/prices`, AssetPrices, { period })),
    }),
    placeholderData: keepPreviousData,
    // The source may take ten seconds not to answer, and a person waits.
    retry: 1,
  });
