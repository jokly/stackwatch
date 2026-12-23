import type { HistoryPeriod } from "@stackwatch/contract/portfolio";
import { StableIncome, Stables } from "@stackwatch/contract/stables";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { ALL_TIME } from "./allTime.ts";
import { get } from "./client.ts";

export type StableDeposit = NonNullable<Stables["stables"]>["deposits"][number];

/** The numbers of the period before stay until the new ones come. "Overview" asks for "All" too. */
export const stablesQuery = (period: HistoryPeriod) =>
  queryOptions({
    queryKey: ["stables", period],
    queryFn: () => get("stables", Stables, { period }),
    placeholderData: keepPreviousData,
    ...(period === "All" && ALL_TIME),
  });

/** A bar a day, week or month. "All" reads the whole history, as `stablesQuery("All")`. */
export const stableIncomeQuery = (period: HistoryPeriod) =>
  queryOptions({
    queryKey: ["stables", "income", period],
    queryFn: () => get("stables/income", StableIncome, { period }),
    placeholderData: keepPreviousData,
    ...(period === "All" && ALL_TIME),
  });
