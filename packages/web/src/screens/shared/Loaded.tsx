import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Button } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Skeleton } from "../../ui/Section.tsx";

/** A request's states, the data dimmed while it is still of the period before. */
export function Loaded<Data>({
  what,
  query,
  keep = false,
  height = "h-64",
  children,
}: {
  /** `the PnL`: what could not be loaded. */
  what: string;
  query: UseQueryResult<Data>;
  /** The last answer stays under the error of a later request; else the error is in its place. */
  keep?: boolean;
  /** Of what is loaded, for the skeleton. */
  height?: "h-64" | "h-70";
  children: (data: Data) => ReactNode;
}) {
  const failed = query.isError && (
    <Notice
      tone="error"
      title={`Could not load ${what}`}
      action={
        <Button size="sm" busy={query.isFetching} onClick={() => void query.refetch()}>
          Try again
        </Button>
      }
    >
      {query.error.message}
    </Notice>
  );
  // With an error, the data is of this very request: the one before stands in only while it loads.
  if (failed && !(keep && query.data !== undefined)) return failed;
  if (query.data === undefined) return <Skeleton className={`${height} w-full`} />;
  return (
    <>
      {failed && <div className="mb-3">{failed}</div>}
      <div
        aria-busy={query.isPlaceholderData}
        className={query.isPlaceholderData ? "opacity-50" : undefined}
      >
        {children(query.data)}
      </div>
    </>
  );
}
