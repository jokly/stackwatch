import { HistoryPeriod } from "@stackwatch/contract/portfolio";
import type { Stables } from "@stackwatch/contract/stables";
import { useQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { latestSnapshotQuery } from "../../api/snapshots.ts";
import { stablesQuery } from "../../api/stables.ts";
import { percent } from "../../format.ts";
import { PageHeader } from "../../ui/AppShell.tsx";
import { Button } from "../../ui/Button.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { Change, Dash, Money } from "../../ui/Money.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Empty, Section, Skeleton, Stat } from "../../ui/Section.tsx";
import { Segmented } from "../../ui/Segmented.tsx";
import { NoSnapshot, SnapshotNotice, SnapshotStatus } from "../shared/Snapshot.tsx";
import { daysText, DepositsTable } from "./DepositsTable.tsx";
import { IncomeBars } from "./IncomeBars.tsx";
import { Transfers } from "./Transfers.tsx";

type Summary = NonNullable<Stables["stables"]>;

const route = getRouteApi("/app/stables");

const DEFAULT: HistoryPeriod = "1M";
const PERIODS = HistoryPeriod.options.map((period) => ({ value: period, label: period }));

export function StablesScreen() {
  const { period = DEFAULT } = route.useSearch();
  const navigate = route.useNavigate();
  const snapshot = useQuery(latestSnapshotQuery);
  const stables = useQuery(stablesQuery(period));
  const failed = [snapshot, stables].find((query) => query.isError);
  const summary = stables.data?.stables;

  /** Dimmed while the numbers are still of the period before. */
  const stale = stables.isPlaceholderData ? { "aria-busy": true, className: "opacity-50" } : {};
  /** In place of the old one: "Back" leaves the screen and does not go through every choice. */
  const choose = (chosen: HistoryPeriod) =>
    void navigate({
      search: { period: chosen === DEFAULT ? undefined : chosen },
      replace: true,
      resetScroll: false,
    });

  return (
    <>
      <PageHeader title="Stables">
        <SnapshotStatus />
      </PageHeader>
      {failed && (
        <div className="mb-6">
          <Notice
            tone="error"
            title="Could not load the stablecoins"
            action={
              <Button
                size="sm"
                busy={snapshot.isFetching || stables.isFetching}
                onClick={() => {
                  void snapshot.refetch();
                  void stables.refetch();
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
      {stables.isPending && <Loading />}
      {summary && (
        <>
          <Money value={summary.totalUsd} size="hero" />
          <div {...stale}>
            <Totals {...summary} />
          </div>
          <Segmented
            label="Period"
            options={PERIODS}
            value={period}
            onChange={choose}
            className="mt-4"
          />
          <IncomeBars period={period} />
          <div {...stale}>
            <Section className="mt-12" title="Deposits">
              {summary.deposits.length === 0 ? (
                <Empty title="No deposits in stablecoins">
                  Dollars in the Earn of an exchange and deposits in protocols appear here with the
                  next snapshot.
                </Empty>
              ) : (
                <DepositsTable deposits={summary.deposits} />
              )}
            </Section>
          </div>
          <Transfers deposits={summary.deposits} />
        </>
      )}
    </>
  );
}

function Totals({ income, depositsUsd, idleUsd, deposits }: Summary) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:gap-x-12">
      <Stat
        label="Income"
        hint={
          <Hint about="income">
            The interest exchanges have paid, and how much the deposits in protocols have grown.
            What you put in or took out is not in it.
          </Hint>
        }
        note={income ? `Over ${daysText(income.days)}` : whyNoIncome(deposits)}
      >
        <Change value={income?.usd ?? null} />
      </Stat>
      <Stat
        label="APY"
        hint={
          <Hint about="APY">
            The income of an average day, as if it came every day of a year and stayed in the
            deposit. It takes 7 days of data.
          </Hint>
        }
      >
        {income?.apy ? percent(income.apy) : <Dash />}
      </Stat>
      <Stat label="In deposits">
        <Money value={depositsUsd} />
      </Stat>
      <Stat
        label="Idle"
        hint={
          <Hint about="idle stablecoins">
            In no deposit, less what you owe. They earn nothing and do not lower the APY.
          </Hint>
        }
      >
        <Money value={idleUsd} />
      </Stat>
    </div>
  );
}

function whyNoIncome(deposits: Summary["deposits"]): string {
  if (deposits.length === 0) return "No deposits";
  return deposits.every(({ days }) => days === null)
    ? "The history is loading"
    : "Less than 7 days of data";
}

function Loading() {
  return (
    <div role="status" aria-label="Loading the stablecoins">
      <Skeleton className="h-14 w-72 max-w-full" />
      <div className="mt-6 mb-8 flex gap-10">
        <Skeleton className="h-12 w-20" />
        <Skeleton className="h-12 w-20" />
        <Skeleton className="h-12 w-20" />
      </div>
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
