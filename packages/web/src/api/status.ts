import { Status } from "@stackwatch/contract/status";
import { queryOptions } from "@tanstack/react-query";
import { get } from "./client.ts";

export const statusQuery = queryOptions({
  queryKey: ["status"],
  queryFn: () => get("status", Status),
});

export type SourceStatus = Status["sources"][number];
