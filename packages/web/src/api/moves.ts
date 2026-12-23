import { Moves, type MovesQuery } from "@stackwatch/contract/moves";
import { infiniteQueryOptions } from "@tanstack/react-query";
import { get } from "./client.ts";

export type Move = Moves["moves"][number];

/** Newest first; the next page is the older ones. */
export const movesQuery = (filter: Pick<MovesQuery, "asset">) =>
  infiniteQueryOptions({
    queryKey: ["moves", filter],
    queryFn: ({ pageParam }) => get("moves", Moves, { ...filter, before: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.next,
  });
