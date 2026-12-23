import { useQuery } from "@tanstack/react-query";
import { latestSnapshotQuery } from "../../api/snapshots.ts";
import { statusQuery } from "../../api/status.ts";
import { useIsSyncing, useSync } from "../../api/sync.ts";
import { Button } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Empty, Skeleton } from "../../ui/Section.tsx";
import { SnapshotStatus as Status } from "../../ui/Snapshot.tsx";
import { useToast } from "../../ui/Toaster.tsx";

/** Takes a snapshot. That it did not come is said by itself, in a toast or a notice. */
export function useRefresh() {
  const toast = useToast();
  const { mutate } = useSync((error) => toast.failed("Could not take a snapshot", error.message));
  return { refreshing: useIsSyncing(), refresh: () => mutate() };
}

/** In the `PageHeader` of every screen with numbers: how fresh they are, and "Refresh". */
export function SnapshotStatus() {
  const { data, isPending } = useQuery(latestSnapshotQuery);
  const { refreshing, refresh } = useRefresh();
  if (isPending) return <Skeleton className="h-9 w-40" />;
  // The screen says that the request failed: "No snapshot yet" would not be true.
  if (!data) return null;
  return (
    <Status
      takenAt={data.snapshot?.takenAt ?? null}
      partial={data.snapshot?.status === "partial"}
      refreshing={refreshing}
      onRefresh={refresh}
    />
  );
}

/** Above the numbers of a screen: which source did not give its part of them, and why. */
export function SnapshotNotice() {
  const { data } = useQuery(latestSnapshotQuery);
  const status = useQuery(statusQuery);
  // Each once: an exchange and the prices may fail for the same reason.
  const errors = [
    ...new Set((status.data?.sources ?? []).flatMap(({ error }) => error?.message ?? [])),
  ];

  const partial = data?.snapshot?.status === "partial";
  if (!data || (!partial && errors.length === 0)) return null;
  const title = partial
    ? "Some values are missing or from an earlier snapshot"
    : data.snapshot === null
      ? "Could not take the first snapshot"
      : // The balances came, the trades did not.
        "The last sync did not bring everything";
  return (
    <div className="mb-6">
      <Notice tone={data.snapshot === null ? "error" : "warn"} title={title}>
        {errors.map((message) => (
          <p key={message}>{message}</p>
        ))}
      </Notice>
    </div>
  );
}

/** In place of the numbers while there is no snapshot. */
export function NoSnapshot() {
  const { refreshing, refresh } = useRefresh();
  return (
    <Empty
      title="No snapshot yet"
      action={
        <Button variant="primary" busy={refreshing} onClick={refresh}>
          Take the first snapshot
        </Button>
      }
    >
      The first one is taken at five minutes past the hour. You can take it now.
    </Empty>
  );
}
