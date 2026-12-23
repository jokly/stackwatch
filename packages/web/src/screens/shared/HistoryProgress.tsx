import { useQuery } from "@tanstack/react-query";
import { type SourceStatus, statusQuery } from "../../api/status.ts";
import { date } from "../../format.ts";
import { Notice } from "../../ui/Notice.tsx";

interface HistoryProgressProps {
  label: string;
  history: NonNullable<SourceStatus["history"]>;
}

/** Up to when a history is loaded. How long it is in all only the exchange knows. */
export function HistoryProgress({ label, history: { syncedTo } }: HistoryProgressProps) {
  return (
    <p className="flex justify-between gap-4 text-caption text-ink-soft">
      <span>{label}</span>
      <span className="num">
        {syncedTo === null ? "Loading" : `Loaded up to ${date(syncedTo)}`}
      </span>
    </p>
  );
}

/** Every exchange whose trades are not all loaded. */
export const useLoadingTrades = (): SourceStatus[] =>
  (useQuery(statusQuery).data?.sources ?? []).filter(({ history }) => history?.complete === false);

/** How far each of them is. */
export function TradesProgress({ exchanges }: { exchanges: SourceStatus[] }) {
  return (
    <div className="mt-3 flex max-w-md flex-col gap-1.5">
      {exchanges.map(
        ({ source, name, history }) =>
          history && <HistoryProgress key={source} label={name} history={history} />,
      )}
    </div>
  );
}

/** Above the average prices and the PnL while the trades do not all stand behind them. */
export function IncompleteHistory() {
  const loading = useLoadingTrades();
  return (
    <div className="mb-6">
      <Notice tone="info" title="The trade history is not complete yet">
        <p>Average prices and PnL count a part of the trades.</p>
        {loading.length > 0 && <TradesProgress exchanges={loading} />}
      </Notice>
    </div>
  );
}
