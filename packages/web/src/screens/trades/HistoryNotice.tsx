import { useQuery } from "@tanstack/react-query";
import { statusQuery } from "../../api/status.ts";
import { Button } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { TradesProgress, useLoadingTrades } from "../shared/HistoryProgress.tsx";

/** While the history of an exchange is not whole, or it is not known whether it is: the list may miss trades. */
export function HistoryNotice() {
  const status = useQuery(statusQuery);
  const loading = useLoadingTrades();
  if (status.isError)
    return (
      <div className="mb-6">
        <Notice
          tone="warn"
          title="Could not check whether all trades are loaded"
          action={
            <Button size="sm" busy={status.isFetching} onClick={() => void status.refetch()}>
              Check again
            </Button>
          }
        >
          {status.error.message}
        </Notice>
      </div>
    );
  if (loading.length === 0) return null;
  const errors = loading.flatMap(({ error }) => error?.message ?? []);
  return (
    <div className="mb-6">
      {errors.length > 0 ? (
        // It may be of the balances: the status does not tell them apart.
        <Notice tone="warn" title="The last sync failed, newer trades may be missing">
          {errors.map((message) => (
            <p key={message}>{message}</p>
          ))}
          <TradesProgress exchanges={loading} />
        </Notice>
      ) : (
        <Notice tone="info" title="The trade history is still loading">
          <p>From the oldest trade to the newest: the latest ones come last.</p>
          <TradesProgress exchanges={loading} />
        </Notice>
      )}
    </div>
  );
}
