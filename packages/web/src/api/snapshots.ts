import { LatestSnapshot } from "@stackwatch/contract/snapshots";
import { queryOptions } from "@tanstack/react-query";
import { get } from "./client.ts";

export const latestSnapshotQuery = queryOptions({
  queryKey: ["snapshots", "latest"],
  queryFn: () => get("snapshots/latest", LatestSnapshot),
});
