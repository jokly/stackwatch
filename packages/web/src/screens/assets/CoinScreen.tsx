import type { AssetDetail } from "@stackwatch/contract/assets";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { assetQuery } from "../../api/assets.ts";
import { latestSnapshotQuery } from "../../api/snapshots.ts";
import { tradesQuery } from "../../api/trades.ts";
import { price, quantity, share } from "../../format.ts";
import { PageHeader } from "../../ui/AppShell.tsx";
import { Asset } from "../../ui/Asset.tsx";
import { Badge } from "../../ui/Badge.tsx";
import { Button } from "../../ui/Button.tsx";
import { type Column, DataTable } from "../../ui/DataTable.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { Change, Dash, Money } from "../../ui/Money.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Section, Skeleton, Stat } from "../../ui/Section.tsx";
import { IncompleteHistory } from "../shared/HistoryProgress.tsx";
import { Moves } from "../shared/Moves.tsx";
import { Parts } from "../shared/Parts.tsx";
import { NoSnapshot, SnapshotNotice, SnapshotStatus } from "../shared/Snapshot.tsx";
import { TradeTable } from "../shared/TradeTable.tsx";
import { PriceHistory } from "./PriceHistory.tsx";

const route = getRouteApi("/app/assets/coin/$asset");

type Position = AssetDetail["positions"][number];

/** A coin's card: what "Assets" says of it, its price, where it lies, its trades and moves. */
export function CoinScreen() {
  const { asset } = route.useParams();
  const snapshot = useQuery(latestSnapshotQuery);
  const coin = useQuery(assetQuery(asset));
  const trades = useInfiniteQuery(tradesQuery({ asset }));
  const failed = [snapshot, coin].find((query) => query.isError);
  const shown = trades.data?.pages.flatMap((page) => page.trades) ?? [];

  return (
    <>
      <PageHeader title={asset} back={{ label: "Assets", render: <Link to="/assets" /> }}>
        <SnapshotStatus />
      </PageHeader>
      {failed && (
        <div className="mb-6">
          <Notice
            tone="error"
            title={`Could not load ${asset}`}
            action={
              <Button
                size="sm"
                busy={snapshot.isFetching || coin.isFetching}
                onClick={() => {
                  void snapshot.refetch();
                  void coin.refetch();
                }}
              >
                Try again
              </Button>
            }
          >
            {failed.error?.message}
          </Notice>
        </div>
      )}
      <SnapshotNotice />
      {snapshot.data?.snapshot === null ? (
        <NoSnapshot />
      ) : (
        <>
          {coin.isPending && <Skeleton className="h-12 w-56" />}
          {coin.data && <Summary coin={coin.data} />}
        </>
      )}
      <PriceHistory key={asset} asset={asset} />
      {coin.data && coin.data.positions.length > 0 && (
        <Places asset={asset} positions={coin.data.positions} />
      )}
      {(trades.isPending || trades.isError || shown.length > 0) && (
        <Section title="Trades" className="mt-12">
          {trades.isError && (
            <Notice
              tone="error"
              title="Could not load the trades"
              action={
                <Button
                  size="sm"
                  busy={trades.isFetching}
                  onClick={() =>
                    void (trades.isFetchNextPageError ? trades.fetchNextPage() : trades.refetch())
                  }
                >
                  Try again
                </Button>
              }
            >
              {trades.error.message}
            </Notice>
          )}
          {(trades.isPending || shown.length > 0) && (
            <TradeTable trades={shown} loading={trades.isPending} />
          )}
          {trades.hasNextPage && !trades.isFetchNextPageError && (
            <Button
              className="mt-4"
              busy={trades.isFetchingNextPage}
              onClick={() => void trades.fetchNextPage()}
            >
              Show older trades
            </Button>
          )}
        </Section>
      )}
      <Moves asset={asset} ready={trades.data !== undefined || trades.isError} optional />
    </>
  );
}

/** Only what there is of the coin: a stablecoin, or one without trades, has no prices of them. */
function Summary({ coin: { historyComplete, held, ...traded } }: { coin: AssetDetail }) {
  const isTraded = traded.averagePriceUsd !== null;
  const isSold = traded.averageSellPriceUsd !== null;
  return (
    <>
      {isTraded && !historyComplete && <IncompleteHistory />}
      {held?.tradesQty != null && (
        <div className="mb-6">
          <Notice tone="warn" title="The quantity differs from the trades">
            You hold {quantity(held.qty)} {held.asset}, the trades add up to{" "}
            {quantity(held.tradesQty)}. Deposits, withdrawals and Convert are not trades: if the
            coin came from elsewhere, add its buy on the “Trades” tab.
          </Notice>
        </div>
      )}
      {held ? (
        <>
          {held.valueUsd !== null && (
            <Money value={held.valueUsd} size="hero" carried={held.stale} />
          )}
          <p className="num mt-1 text-ink-soft">
            {quantity(held.qty)} {held.asset}
            {held.priceUsd !== null && ` at ${price(held.priceUsd)}`}
          </p>
        </>
      ) : (
        <p className="text-ink-soft">None in the last snapshot.</p>
      )}
      <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
        {held?.share != null && <Stat label="Share">{share(held.share)}</Stat>}
        {isTraded && (
          <>
            <Stat label="Average buy price">
              {traded.averagePriceUsd === null ? <Dash /> : price(traded.averagePriceUsd)}
            </Stat>
            <Stat
              label="Invested"
              hint={
                <Hint about="what is invested">
                  What the coins held cost at the average price, fees included.
                </Hint>
              }
            >
              {held?.investedUsd == null ? <Dash /> : <Money value={held.investedUsd} />}
            </Stat>
            <Stat
              label="Unrealized PnL"
              note={
                held?.unrealizedPnl?.ratio == null ? undefined : (
                  <Change value={held.unrealizedPnl.ratio} as="percent" />
                )
              }
            >
              <Change value={held?.unrealizedPnl?.usd ?? null} />
            </Stat>
          </>
        )}
        {isSold && (
          <>
            <Stat
              label="Average sell price"
              hint={
                <Hint about="the average sell price">
                  What the sells got for one coin, by their quantity, the fee taken off.
                </Hint>
              }
            >
              {traded.averageSellPriceUsd === null ? <Dash /> : price(traded.averageSellPriceUsd)}
            </Stat>
            <Stat label="Realized PnL">
              <Change value={traded.realizedPnlUsd} />
            </Stat>
          </>
        )}
      </div>
    </>
  );
}

const PLACES: Column<Position>[] = [
  {
    key: "account",
    header: "Account",
    text: true,
    // As on "Stables": the protocol first, the account under it.
    cell: ({ account, protocol, type }) => (
      <Asset
        symbol={protocol ?? account.name}
        name={protocol === null ? undefined : account.name}
        badge={type === "loan" && <Badge>Loan</Badge>}
      />
    ),
  },
  { key: "quantity", header: "Quantity", cell: ({ qty }) => quantity(qty) },
  {
    key: "value",
    header: "Value",
    cell: ({ valueUsd, stale }) =>
      valueUsd === null ? <Dash /> : <Money value={valueUsd} carried={stale} />,
  },
];

function Places({ asset, positions }: { asset: string; positions: Position[] }) {
  return (
    <Section title="Where it is" className="mt-12">
      <DataTable
        label="Where it is"
        columns={PLACES}
        rows={positions}
        rowKey={({ account, protocol, type }) => `${account.id} ${protocol} ${type}`}
        rowName={({ account, protocol, type }) =>
          [type === "loan" && "Loan", protocol, account.name].filter(Boolean).join(", ")
        }
        rowMore={({ parts }) => parts && <Parts of={asset} parts={parts} />}
      />
    </Section>
  );
}
