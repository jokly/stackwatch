import type { Capital } from "@stackwatch/contract/capital";
import { useQuery } from "@tanstack/react-query";
import { capitalQuery } from "../../api/capital.ts";
import { latestSnapshotQuery } from "../../api/snapshots.ts";
import { calendarDay, money } from "../../format.ts";
import { PageHeader } from "../../ui/AppShell.tsx";
import { Button } from "../../ui/Button.tsx";
import { Change, Money } from "../../ui/Money.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Skeleton, Stat } from "../../ui/Section.tsx";
import { IncompleteHistory } from "../shared/HistoryProgress.tsx";
import { NoSnapshot, SnapshotNotice, SnapshotStatus } from "../shared/Snapshot.tsx";
import { Accounts } from "./Accounts.tsx";
import { whyInexact } from "./inexact.ts";
import { Records } from "./Records.tsx";

export function CapitalScreen() {
  const snapshot = useQuery(latestSnapshotQuery);
  const capital = useQuery(capitalQuery);
  const failed = [snapshot, capital].find((query) => query.isError);

  return (
    <>
      <PageHeader title="Capital">
        <SnapshotStatus />
      </PageHeader>
      {failed && (
        <div className="mb-6">
          <Notice
            tone="error"
            title="Could not load the capital"
            action={
              <Button
                size="sm"
                busy={snapshot.isFetching || capital.isFetching}
                onClick={() => {
                  void snapshot.refetch();
                  void capital.refetch();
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
          {capital.isPending && <Loading />}
          {capital.data && (
            <>
              <Summary {...capital.data} />
              <Records {...capital.data} />
              <Accounts {...capital.data} />
            </>
          )}
        </>
      )}
    </>
  );
}

function Summary({ records, total }: Capital) {
  const [newest] = records;
  if (!newest) return null;
  return (
    <div className="mb-12">
      {records.some(({ change }) => change?.doubts.tradesLoading) && <IncompleteHistory />}
      <Money value={newest.capitalUsd} size="hero" />
      <p className="mt-1 text-caption text-ink-faint">{calendarDay(newest.day)}</p>
      {total && (
        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 sm:flex sm:gap-x-12">
          <Stat label={`Since ${calendarDay(total.since)}`}>
            <Change value={total.changeUsd} />
          </Stat>
          <Stat label="Coins">
            <Change value={total.coinsUsd} />
          </Stat>
          <Stat label="Stables">
            <Change value={total.stablesUsd} />
          </Stat>
          <Stat
            label="Saved"
            note={
              total.savedMonthlyUsd === null
                ? undefined
                : `${money(total.savedMonthlyUsd)} a month on average`
            }
          >
            <Change value={total.savedUsd} />
          </Stat>
        </div>
      )}
      {records.some((record) => whyInexact(record).length > 0) && (
        <p className="mt-3 text-caption text-ink-soft">
          Some of it is inexact: a triangle next to a date below says why.
        </p>
      )}
    </div>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Loading the capital">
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
