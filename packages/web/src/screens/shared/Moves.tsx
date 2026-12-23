import { useInfiniteQuery } from "@tanstack/react-query";
import { useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { type Move, movesQuery } from "../../api/moves.ts";
import { dateTime, quantity } from "../../format.ts";
import { Address, Asset } from "../../ui/Asset.tsx";
import { Badge } from "../../ui/Badge.tsx";
import { Button } from "../../ui/Button.tsx";
import { type Column, DataTable } from "../../ui/DataTable.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Empty, Section } from "../../ui/Section.tsx";
import { HistoryProgress } from "./HistoryProgress.tsx";

const KINDS = {
  deposit: "Deposit",
  internal: "From a user of the exchange",
  withdrawal: "Withdrawal",
};
const STATES = { done: null, pending: "In progress", failed: "Failed" };
const nameOf = (move: Move) => `${KINDS[move.kind]} of ${move.asset}, ${dateTime(move.at)}`;

const COLUMNS: Column<Move>[] = [
  {
    key: "move",
    header: "Move",
    text: true,
    cell: (move) => (
      <Asset
        symbol={move.asset}
        name={dateTime(move.at)}
        badge={STATES[move.state] && <Badge>{STATES[move.state]}</Badge>}
      />
    ),
  },
  { key: "kind", header: "Type", text: true, cell: (move) => KINDS[move.kind] },
  {
    key: "quantity",
    header: "Quantity",
    cell: ({ direction, qty }) => `${direction === "in" ? "+" : "−"}${quantity(qty)}`,
  },
  {
    key: "fee",
    header: "Fee",
    detail: true,
    cell: ({ feeQty, asset }) => (feeQty === "0" ? null : `${quantity(feeQty)} ${asset}`),
  },
  {
    key: "chain",
    header: "Network",
    detail: true,
    cell: ({ chain, exchange }) => chain ?? exchange,
  },
  {
    key: "where",
    header: "From or to",
    text: true,
    detail: true,
    cell: ({ wallet, address }) => wallet ?? (address && <Address value={address} />),
  },
];

/** Where an address leads to this part: `/assets/trades?asset=SOL#moves`. */
export const MOVES = "moves";

interface MovesProps {
  asset: string | undefined;
  /** What is above has its height: the place of this part will not move any more. */
  ready: boolean;
  /** Not there at all when there are none: on a coin's card. */
  optional?: boolean;
}

/** Coins that came to an exchange or left it without a trade: history only, in no number. */
export function Moves({ asset, ready, optional = false }: MovesProps) {
  const moves = useInfiniteQuery(movesQuery({ asset }));
  const hash = useLocation({ select: (location) => location.hash });
  const href = useLocation({ select: (location) => location.href });
  const place = useRef<HTMLDivElement>(null);
  /** The address it scrolled for: another one leads here again. */
  const scrolled = useRef<string>(null);
  const loaded = moves.data !== undefined || moves.isError;
  // Once both lists are there: before, the trades coming in would push this part down again. No
  // element has the hash as its ID, or the router would scroll to it too early.
  useEffect(() => {
    if (hash !== MOVES || scrolled.current === href || !ready || !loaded) return;
    scrolled.current = href;
    place.current?.scrollIntoView();
  }, [hash, href, ready, loaded]);
  const shown = moves.data?.pages.flatMap((page) => page.moves) ?? [];
  const history = moves.data?.pages[0]?.history;
  const failed = (retry: () => unknown) =>
    moves.isError && (
      <Notice
        tone="error"
        title="Could not load the deposits and withdrawals"
        action={
          <Button size="sm" busy={moves.isFetching} onClick={() => void retry()}>
            Try again
          </Button>
        }
      >
        {moves.error.message}
      </Notice>
    );

  // While the history loads, its notice says why there are none yet.
  const isNone = shown.length === 0 && !moves.isPending && !moves.isError && history?.complete;
  if (optional && isNone) return null;
  return (
    <div ref={place} className="mt-12">
      <Section title="Deposits and withdrawals">
        {history && !history.complete && (
          <div className="mb-6">
            <Notice tone="info" title="The history of deposits and withdrawals is still loading">
              <p>From the oldest to the newest: the latest ones come last.</p>
              <div className="mt-3 max-w-md">
                <HistoryProgress label="Deposits and withdrawals" history={history} />
              </div>
            </Notice>
          </div>
        )}
        {!moves.isFetchNextPageError && failed(moves.refetch)}
        {moves.data && shown.length === 0 && (
          <Empty
            title={
              asset ? `No deposits or withdrawals of ${asset}` : "No deposits or withdrawals yet"
            }
          >
            They come from your exchanges with the sync.
          </Empty>
        )}
        {(moves.isPending || shown.length > 0) && (
          <>
            <p className="mb-3 text-ink-soft">
              Moves of your own coins, not trades: they change no average price or PnL. If a coin
              came from elsewhere, add its buy {optional ? "on the “Trades” tab" : "above"}.
            </p>
            <DataTable
              label="Deposits and withdrawals"
              columns={COLUMNS}
              rows={shown}
              rowKey={(move) => String(move.id)}
              rowName={nameOf}
              loadingRows={moves.isPending ? 4 : 0}
            />
          </>
        )}
        {moves.isFetchNextPageError
          ? failed(moves.fetchNextPage)
          : moves.hasNextPage && (
              <Button
                className="mt-4"
                busy={moves.isFetchingNextPage}
                onClick={() => void moves.fetchNextPage()}
              >
                Show older moves
              </Button>
            )}
      </Section>
    </div>
  );
}
