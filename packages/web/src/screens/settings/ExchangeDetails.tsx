import type { SourceStatus } from "../../api/status.ts";
import { ago, date, until } from "../../format.ts";
import { Notice } from "../../ui/Notice.tsx";
import { useNow } from "../../ui/useNow.ts";
import { HistoryProgress } from "../shared/HistoryProgress.tsx";

/** Under an exchange in the list: how far its trades are loaded and what its API key is like. */
export function ExchangeDetails({ source }: { source: SourceStatus }) {
  const { name, history, asksKey, key: apiKey, lastOkAt } = source;
  return (
    <div className="flex flex-col gap-3">
      {history && !history.complete && <HistoryProgress label="Trade history" history={history} />}
      {apiKey && <ApiKey exchange={name} {...apiKey} />}
      {/* It has synced: then the key was asked about too. */}
      {asksKey && !apiKey && lastOkAt !== null && (
        <Notice tone="warn" title="Could not check the API key">
          When it expires and whether it can only read is not known. The next sync checks it again,
          the reason is in the Worker's log.
        </Notice>
      )}
    </div>
  );
}

type ApiKeyProps = NonNullable<SourceStatus["key"]> & { exchange: string };

function ApiKey({ exchange, checkedAt, expiresAt, term, readOnly }: ApiKeyProps) {
  const now = useNow();
  const replace = `Make a new read-only key on ${exchange} and put it into the Worker's secrets, as docs/install.md in the repository says.`;
  return (
    <>
      <p className="text-caption text-ink-soft">
        {expiresAt === null
          ? "The API key does not expire"
          : `The API key ${term === "expired" ? "expired" : "expires"} on ${date(expiresAt)}`}
        {`, checked ${ago(checkedAt, now)}`}
      </p>
      {term === "expiring" && expiresAt !== null && (
        <Notice tone="warn" title={`The API key expires ${until(expiresAt, now)}`}>
          After that no new trades come in. {replace}
        </Notice>
      )}
      {term === "expired" && (
        <Notice tone="warn" title="The API key has expired">
          No new trades come in. {replace}
        </Notice>
      )}
      {!readOnly && (
        <Notice tone="warn" title="The API key can do more than read">
          stackwatch only reads, and a key that can trade or withdraw is a risk if it leaks.{" "}
          {replace} Then delete this one.
        </Notice>
      )}
    </>
  );
}
