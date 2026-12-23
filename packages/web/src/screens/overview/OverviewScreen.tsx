import type { Portfolio } from "@stackwatch/contract/portfolio";
import { useQuery } from "@tanstack/react-query";
import { portfolioQuery } from "../../api/portfolio.ts";
import { stablesQuery } from "../../api/stables.ts";
import { latestSnapshotQuery } from "../../api/snapshots.ts";
import { PageHeader } from "../../ui/AppShell.tsx";
import { Button } from "../../ui/Button.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { date } from "../../format.ts";
import { Change, Dash, Money } from "../../ui/Money.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Skeleton, Stat } from "../../ui/Section.tsx";
import { WRITE_OFF } from "../shared/advice.ts";
import { IncompleteHistory } from "../shared/HistoryProgress.tsx";
import { NoSnapshot, SnapshotNotice, SnapshotStatus } from "../shared/Snapshot.tsx";
import { Allocations, ByKind } from "./Allocations.tsx";
import { Earned } from "./Earned.tsx";
import { EarnedParts } from "./EarnedParts.tsx";
import { ValueHistory } from "./ValueHistory.tsx";

type Summary = NonNullable<Portfolio["portfolio"]>;

export function OverviewScreen() {
  const snapshot = useQuery(latestSnapshotQuery);
  const portfolio = useQuery(portfolioQuery);
  const failed = [snapshot, portfolio].find((query) => query.isError);
  const summary = portfolio.data?.portfolio;

  return (
    <>
      <PageHeader title="Overview">
        <SnapshotStatus />
      </PageHeader>
      {failed && (
        <div className="mb-6">
          <Notice
            tone="error"
            title="Could not load the overview"
            action={
              <Button
                size="sm"
                busy={snapshot.isFetching || portfolio.isFetching}
                onClick={() => {
                  void snapshot.refetch();
                  void portfolio.refetch();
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
      {summary === null && <NoSnapshot />}
      {portfolio.isPending && <Loading />}
      {summary && (
        <>
          {!summary.historyComplete && <IncompleteHistory />}
          <Money value={summary.totalUsd} size="hero" />
          <div className="mt-4">
            <Earned earned={summary.earned} />
            {/* Of all the time, unlike what was earned: a line of their own. */}
            <div className="mt-4 flex flex-col gap-y-4 border-t border-line pt-4 xl:flex-row">
              <Pnl pnl={summary.pnl} />
              <StableIncome />
            </div>
          </div>
          <ValueHistory />
          <div className="mt-12 grid gap-x-12 gap-y-10 md:grid-cols-2">
            <EarnedParts {...summary} />
            <ByKind {...summary} />
          </div>
          <Allocations {...summary} />
        </>
      )}
    </>
  );
}

/** Since the first trade: each says of what it is. */
function Pnl({ pnl }: Pick<Summary, "pnl">) {
  return (
    <div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-4 sm:flex sm:gap-x-12">
        <Stat
          label="Total PnL"
          hint={
            <Hint about="total PnL">
              Realized and unrealized together, over all the trades stackwatch knows. A reward
              counts as bought at $0. Not counted: stablecoins and their income, coins without
              trades or rewards, what a wallet has on top of the trades.
            </Hint>
          }
          note={pnl ? "All time" : "No known buys"}
        >
          <Change value={pnl?.totalUsd ?? null} />
        </Stat>
        <Stat label="Realized" note="Coins sold">
          <Change value={pnl?.realizedUsd ?? null} />
        </Stat>
        <Stat label="Unrealized" note="Coins held">
          <Change value={pnl?.unrealizedUsd ?? null} />
        </Stat>
        <Stat
          label="Invested"
          hint={
            <Hint about="invested">
              What the coins held cost: the average price of the trades × the quantity unrealized
              PnL is of. Coins without a price are not in it.
            </Hint>
          }
          note="Coins held"
        >
          {pnl?.investedUsd ? <Money value={pnl.investedUsd} /> : <Dash />}
        </Stat>
      </div>
      {pnl && pnl.unpriced.length > 0 && (
        <p className="mt-2 text-caption text-ink-soft">
          No price, so not in unrealized and total PnL: {pnl.unpriced.join(", ")}. {WRITE_OFF}
        </p>
      )}
      {pnl && pnl.differing.length > 0 && (
        <p className="mt-2 text-caption text-ink-soft">
          Quantities differ from the trades: {pnl.differing.join(", ")}
        </p>
      )}
    </div>
  );
}

/**
 * Not in the PnL: the history of the deposits' income is shorter than that of the trades. A request
 * of its own, which the rest of the screen does not wait for.
 */
function StableIncome() {
  const { data, isPending, isError, isFetching, refetch } = useQuery(stablesQuery("All"));
  const income = data?.stables?.income ?? null;
  return (
    <div className="border-t border-line pt-4 xl:ml-12 xl:border-t-0 xl:border-l xl:pt-0 xl:pl-12">
      <Stat
        label="Stablecoin income"
        hint={
          <Hint about="stablecoin income">
            What your stablecoin deposits have earned over all the data there is, as on “Stables”.
            Not in the PnL: the income of the deposits is known for less time than the trades.
          </Hint>
        }
        note={
          isError && !data ? (
            <Button size="sm" variant="ghost" busy={isFetching} onClick={() => void refetch()}>
              Try again
            </Button>
          ) : isPending ? (
            "Loading"
          ) : income ? (
            `Since ${date(income.since)}`
          ) : (
            "Under 7 days of data"
          )
        }
      >
        {isPending ? <Skeleton className="h-6 w-20" /> : <Change value={income?.usd ?? null} />}
      </Stat>
    </div>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Loading the overview">
      <Skeleton className="h-14 w-72 max-w-full" />
      <div className="mt-6 mb-8 flex flex-col gap-x-24 gap-y-8 xl:flex-row">
        {["earned", "pnl"].map((row) => (
          <div key={row} className="flex gap-10">
            <Skeleton className="h-12 w-20" />
            <Skeleton className="h-12 w-20" />
            <Skeleton className="h-12 w-20" />
          </div>
        ))}
      </div>
      <Skeleton className="h-70 w-full" />
    </div>
  );
}
