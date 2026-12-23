import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Button } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Skeleton } from "../../ui/Section.tsx";

/** A request's states, the data dimmed while it is still of the period before. */
export function Loaded<Data>({
  what,
  query,
  children,
}: {
  /** `the PnL`: what could not be loaded. */
  what: string;
  query: UseQueryResult<Data>;
  children: (data: Data) => ReactNode;
}) {
  if (query.isError) {
    return (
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
  }
  if (query.isPending) return <Skeleton className="h-64 w-full" />;
  return (
    <div
      aria-busy={query.isPlaceholderData}
      className={query.isPlaceholderData ? "opacity-50" : undefined}
    >
      {children(query.data)}
    </div>
  );
}
