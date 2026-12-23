import { useQuery } from "@tanstack/react-query";
import { statusQuery } from "../../api/status.ts";
import { PageHeader } from "../../ui/AppShell.tsx";
import { Button } from "../../ui/Button.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Section, Skeleton } from "../../ui/Section.tsx";
import { SourceRow } from "../../ui/SourceRow.tsx";
import { ExchangeDetails } from "./ExchangeDetails.tsx";
import { ManualBalances } from "./ManualBalances.tsx";
import { Wallets } from "./Wallets.tsx";

export function SettingsScreen() {
  const status = useQuery(statusQuery);

  return (
    <>
      <PageHeader title="Settings" />
      <Section title="Sources">
        {status.isPending && (
          <div role="status" aria-label="Loading">
            <Skeleton className="h-12 w-full" />
          </div>
        )}
        {status.isError && (
          <Notice
            tone="error"
            title="Could not load the status"
            action={
              <Button size="sm" busy={status.isFetching} onClick={() => void status.refetch()}>
                Try again
              </Button>
            }
          >
            {status.error.message}
          </Notice>
        )}
        {status.data && (
          <ul>
            {status.data.sources.map((source) => (
              <SourceRow
                key={source.source}
                name={source.name}
                lastOkAt={source.lastOkAt}
                error={source.error}
              >
                <ExchangeDetails source={source} />
              </SourceRow>
            ))}
          </ul>
        )}
      </Section>
      <Wallets />
      <ManualBalances />
    </>
  );
}
