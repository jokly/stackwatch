import { AssetDetail, Assets } from "@stackwatch/contract/assets";
import { queryOptions } from "@tanstack/react-query";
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
