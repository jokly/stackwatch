import { isMovesComplete, type Move } from "@stackwatch/core/moves/move";
import { period } from "@stackwatch/core/charts/period";
import type { TimeWindow } from "@stackwatch/core/trades/tradeHistory";
import type { TradePlace } from "./trades.ts";

/** A move as a person sees it in the list. */
export type ListedMove = Move & {
  id: number;
  /** Its name. */
  exchange: string;
  /** The name of the connected wallet the address is of. */
  wallet: string | null;
};
export type MovePage = {
  asset?: string | undefined;
  before?: TradePlace | undefined;
  from?: number | undefined;
  to?: number | undefined;
  limit?: number | undefined;
};

/** `db/moves.ts` */
export type MoveStore = {
  /** Newest first. */
  latest(page: MovePage & TimeWindow & { limit: number }): Promise<ListedMove[]>;
};

const PAGE = 100;

/** Deposits and withdrawals of the exchanges: history only, in no number. */
export const moveUseCases = (moves: MoveStore, syncedTo: () => Promise<number | null>) => ({
  /** Newest first; `next` is the `before` of the page after it. */
  page: async ({ from = 0, to = Number.MAX_SAFE_INTEGER, limit = PAGE, ...filter }: MovePage) => {
    // One more than is shown: it tells whether there is a next page.
    const found = await moves.latest({ ...filter, ...period(from, to), limit: limit + 1 });
    const shown = found.slice(0, limit);
    const last = shown.at(-1);
    return {
      moves: shown,
      next: last && found.length > limit ? { at: last.at, id: last.id } : null,
    };
  },
  progress: async (now: number) => {
    const to = await syncedTo();
    // Later than now when no exchange has moves: there is nothing to wait for and no date to tell.
    return { complete: isMovesComplete(to, now), syncedTo: to !== null && to > now ? null : to };
  },
});
export type MoveUseCases = ReturnType<typeof moveUseCases>;
