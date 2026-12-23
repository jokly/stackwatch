import {
  type NewTrade,
  TradedAssets,
  TradeFees,
  Trades,
  type TradesQuery,
} from "@stackwatch/contract/trades";
import {
  infiniteQueryOptions,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { calendarTimes } from "./capital.ts";
import { get, send } from "./client.ts";

export type Trade = Trades["trades"][number];
/** `from` and `to`: days of this browser's calendar, `2026-12-01`, both whole. */
export type TradeFilter = Pick<TradesQuery, "asset" | "side"> & {
  from?: string | undefined;
  to?: string | undefined;
};

/** A day before 1970 is none: a date field gives `0002-12-01` while its year is typed. */
const timesOf = (day: string | undefined) =>
  day === undefined || day < "1970-01-02" ? undefined : calendarTimes(day);

/** "From" later than "To": the server refuses such days. The same day in both is that day whole. */
export function isBackwards({ from, to }: TradeFilter): boolean {
  const [first, last] = [timesOf(from), timesOf(to)];
  return first !== undefined && last !== undefined && first.from >= last.to;
}

/** The days become their midnights here: the server does not know the time zone. */
const paramsOf = ({ from, to, ...filter }: TradeFilter) => ({
  ...filter,
  from: timesOf(from)?.from.toString(),
  to: timesOf(to)?.to.toString(),
});

/** Newest first; the next page is the older ones. */
export const tradesQuery = (filter: TradeFilter) =>
  infiniteQueryOptions({
    queryKey: ["trades", filter],
    queryFn: ({ pageParam }) => get("trades", Trades, { ...paramsOf(filter), before: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.next,
  });

/**
 * What all the trades of the filter paid in fees, not only the pages loaded. It reads every trade:
 * once an hour, or on "Refresh" (`cloudflare.md`).
 */
export const tradeFeesQuery = (filter: TradeFilter) =>
  queryOptions({
    queryKey: ["trades", "fees", filter],
    queryFn: () => get("trades/fees", TradeFees, paramsOf(filter)),
    refetchInterval: false,
    staleTime: 60 * 60_000,
  });

/** The coins to filter by. */
export const tradedAssetsQuery = queryOptions({
  queryKey: ["trades", "assets"],
  queryFn: () => get("trades/assets", TradedAssets),
});

/** A trade changes the average prices and the PnL: everything is asked for again. */
export function useAddTrade() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (trade: NewTrade) => send("POST", "trades", trade),
    onSuccess: () => client.invalidateQueries(),
  });
}

/** Only a manual one. After a failure too: it may be deleted already. */
export function useDeleteTrade() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: Trade) => send("DELETE", `trades/${id}`),
    onSettled: () => client.invalidateQueries(),
  });
}
