import { CircleAlert, CircleCheck, CircleDashed } from "lucide-react";
import type { ReactNode } from "react";
import { ago, dateTime } from "../format.ts";
import { useNow } from "./useNow.ts";

interface SourceRowProps {
  name: string;
  lastOkAt: number | null;
  /** The one that still stands: the server drops it after a later success. */
  error: { message: string } | null;
  /** Under the state: how far the history is loaded, when the key expires. */
  children?: ReactNode;
}

/** One source in a list (`ul`): whether its last sync went well, and what it said if not. */
export function SourceRow({ name, lastOkAt, error, children }: SourceRowProps) {
  const now = useNow();
  return (
    <li className="flex gap-3 border-t border-line py-3.5 first:border-t-0">
      {error ? (
        <CircleAlert aria-hidden className="mt-0.5 size-4.5 shrink-0 text-loss" />
      ) : lastOkAt === null ? (
        <CircleDashed aria-hidden className="mt-0.5 size-4.5 shrink-0 text-ink-faint" />
      ) : (
        <CircleCheck aria-hidden className="mt-0.5 size-4.5 shrink-0 text-lume" />
      )}
      <div className="min-w-0 grow">
        <div className="flex flex-wrap justify-between gap-x-4">
          <span className="font-medium">{name}</span>
          <span
            className="text-ink-soft"
            title={lastOkAt === null ? undefined : dateTime(lastOkAt)}
          >
            {lastOkAt === null ? "Never synced" : `Synced ${ago(lastOkAt, now)}`}
          </span>
        </div>
        {error && <p className="mt-0.5 wrap-anywhere text-loss">{error.message}</p>}
        {children && <div className="mt-2">{children}</div>}
      </div>
    </li>
  );
}
