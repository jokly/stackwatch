import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { X } from "lucide-react";
import {
  isBackwards,
  tradedAssetsQuery,
  tradeFeesQuery,
  type TradeFilter,
  tradesQuery,
} from "../../api/trades.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { Input } from "../../ui/Field.tsx";
import { Dash, Money } from "../../ui/Money.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Empty, Section, Skeleton, Stat } from "../../ui/Section.tsx";
import { Segmented } from "../../ui/Segmented.tsx";
import { Select } from "../../ui/Select.tsx";
import { AssetsHeader } from "../shared/AssetsHeader.tsx";
import { AddTrade } from "./AddTrade.tsx";
import { HistoryNotice } from "./HistoryNotice.tsx";
import { Moves } from "../shared/Moves.tsx";
import { TradeTable } from "../shared/TradeTable.tsx";

const route = getRouteApi("/app/assets/trades");

const NO_FILTER = { asset: undefined, side: undefined, from: undefined, to: undefined };

/** No filter. Not a coin: their names are in capitals. */
const ALL = "all";
const SIDES = [
  { value: ALL, label: "All" },
  { value: "buy", label: "Buy" },
  { value: "sell", label: "Sell" },
  { value: "reward", label: "Reward" },
] as const;

export function TradesScreen() {
  const filter = route.useSearch();
  const navigate = route.useNavigate();
  const backwards = isBackwards(filter);
  const trades = useInfiniteQuery({ ...tradesQuery(filter), enabled: !backwards });
  const loading = trades.isPending && !backwards;
  // A reward has no fee: not even a zero.
  const fees = useQuery({
    ...tradeFeesQuery(filter),
    enabled: !backwards && filter.side !== "reward",
  });

  /** In place of the old one: "Back" leaves the screen and does not go through every choice. */
  const choose = (change: TradeFilter) =>
    void navigate({ search: { ...filter, ...change }, replace: true, resetScroll: false });

  const shown = trades.data?.pages.flatMap((page) => page.trades) ?? [];
  const filtered = Object.values(filter).some((value) => value !== undefined);

  return (
    <>
      <AssetsHeader>
        <AddTrade />
      </AssetsHeader>
      {/* About the list: without one its own error says enough. */}
      {trades.data && <HistoryNotice />}
      <Section title="History" actions={<Filters filter={filter} onChoose={choose} />}>
        {backwards && (
          <Notice
            tone="warn"
            title="The start date is later than the end date"
            action={
              <Button size="sm" onClick={() => choose({ from: undefined, to: undefined })}>
                Show all dates
              </Button>
            }
          />
        )}
        {trades.isError && !trades.isFetchNextPageError && (
          <Failed retrying={trades.isFetching} onRetry={() => void trades.refetch()}>
            {trades.error.message}
          </Failed>
        )}
        {trades.data && shown.length === 0 && (
          <Empty
            title={filtered ? "No trades match the filters" : "No trades yet"}
            action={filtered && <Button onClick={() => choose(NO_FILTER)}>Show all trades</Button>}
          >
            {!filtered &&
              "Spot trades for USDT and USDC come from your exchanges at five minutes past every hour. Add the ones made elsewhere yourself."}
          </Empty>
        )}
        {shown.length > 0 && filter.side !== "reward" && (
          <div className="mb-4">
            <Stat
              label="Fees paid"
              note={
                fees.isError ? (
                  <Button
                    size="sm"
                    className="mt-1"
                    busy={fees.isFetching}
                    onClick={() => void fees.refetch()}
                  >
                    Could not load them. Try again
                  </Button>
                ) : filtered ? (
                  "Of the trades that match"
                ) : (
                  "All time"
                )
              }
            >
              {fees.data ? (
                <Money value={fees.data.feesUsd} />
              ) : fees.isError ? (
                <Dash />
              ) : (
                <Skeleton className="my-1 h-5 w-20" />
              )}
            </Stat>
          </div>
        )}
        {(loading || shown.length > 0) && <TradeTable trades={shown} loading={loading} />}
        {trades.isFetchNextPageError ? (
          <Failed retrying={trades.isFetching} onRetry={() => void trades.fetchNextPage()}>
            {trades.error.message}
          </Failed>
        ) : (
          trades.hasNextPage && (
            <Button
              className="mt-4"
              busy={trades.isFetchingNextPage}
              onClick={() => void trades.fetchNextPage()}
            >
              Show older trades
            </Button>
          )
        )}
      </Section>
      <Moves asset={filter.asset} ready={!loading} />
    </>
  );
}

interface FiltersProps {
  filter: TradeFilter;
  onChoose: (change: TradeFilter) => void;
}

function Filters({ filter: { asset, side, from, to }, onChoose }: FiltersProps) {
  const known = useQuery(tradedAssetsQuery).data?.assets ?? [];
  // The address may name a coin there are no trades of.
  const coins = asset === undefined || known.includes(asset) ? known : [asset, ...known];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented
        label="Type"
        options={SIDES}
        value={side ?? ALL}
        onChange={(value) => onChoose({ side: value === ALL ? undefined : value })}
      />
      <Select
        label="Coin"
        options={[
          { value: ALL, label: "All" },
          ...coins.map((coin) => ({ value: coin, label: coin })),
        ]}
        value={asset ?? ALL}
        onChange={(value) => onChoose({ asset: value === ALL ? undefined : value })}
      />
      <Input
        type="date"
        aria-label="From"
        prefix="From"
        value={from ?? ""}
        max={to}
        onChange={(event) => onChoose({ from: event.currentTarget.value || undefined })}
      />
      <Input
        type="date"
        aria-label="To"
        prefix="To"
        value={to ?? ""}
        min={from}
        onChange={(event) => onChoose({ to: event.currentTarget.value || undefined })}
      />
      {(from !== undefined || to !== undefined) && (
        <IconButton
          icon={X}
          label="Clear the dates"
          onClick={() => onChoose({ from: undefined, to: undefined })}
        />
      )}
    </div>
  );
}

interface FailedProps {
  children: string;
  retrying: boolean;
  onRetry: () => void;
}

function Failed({ children, retrying, onRetry }: FailedProps) {
  return (
    <Notice
      tone="error"
      title="Could not load the trades"
      action={
        <Button size="sm" busy={retrying} onClick={onRetry}>
          Try again
        </Button>
      }
    >
      {children}
    </Notice>
  );
}
