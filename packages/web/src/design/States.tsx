import { PageHeader } from "../ui/AppShell.tsx";
import { Badge } from "../ui/Badge.tsx";
import { Button } from "../ui/Button.tsx";
import { DataTable } from "../ui/DataTable.tsx";
import { Notice } from "../ui/Notice.tsx";
import { Empty } from "../ui/Section.tsx";
import { SnapshotStatus } from "../ui/Snapshot.tsx";
import { SourceRow } from "../ui/SourceRow.tsx";
import { ValueChart } from "../ui/charts/ValueChart.tsx";
import { HistoryProgress } from "../screens/shared/HistoryProgress.tsx";
import { TAKEN_AT } from "./demo.ts";
import { Specimen, Variant } from "./Specimen.tsx";

const HOUR = 60 * 60_000;
const LOADING = { complete: false, syncedTo: TAKEN_AT - 400 * 24 * HOUR };
const nothing = () => undefined;

export function States() {
  return (
    <>
      <PageHeader title="States of the data" />
      <Specimen
        title="Snapshot"
        from="Snapshot.tsx"
        note="On every screen with numbers. The hand goes round in the hour between two snapshots, so a look is enough to see how old they are."
      >
        <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
          <Variant name="fresh">
            <SnapshotStatus takenAt={TAKEN_AT} onRefresh={nothing} />
          </Variant>
          <Variant name="partial">
            <SnapshotStatus takenAt={TAKEN_AT} partial onRefresh={nothing} />
          </Variant>
          <Variant name="late, over 75 minutes">
            <SnapshotStatus takenAt={TAKEN_AT - 3 * HOUR} onRefresh={nothing} />
          </Variant>
          <Variant name="refreshing">
            <SnapshotStatus takenAt={TAKEN_AT} refreshing onRefresh={nothing} />
          </Variant>
          <Variant name="none yet">
            <SnapshotStatus takenAt={null} onRefresh={nothing} />
          </Variant>
        </div>
      </Specimen>
      <Specimen
        title="Notice"
        from="Notice.tsx"
        note="Stays above the numbers it is about while it is true. It says what happened, then what that means for them. What an action led to is a toast."
      >
        <div className="flex flex-col gap-3">
          <Notice tone="info" title="The trade history is still loading">
            <p>Average prices and PnL are incomplete until it is done.</p>
            <div className="mt-3 max-w-md">
              <HistoryProgress label="Bybit" history={LOADING} />
            </div>
          </Notice>
          <Notice tone="warn" title="Zerion did not answer, the last values are carried over">
            Aave, Morpho and Sky are as of 13:05.
          </Notice>
          <Notice
            tone="warn"
            title="You hold 24.5 SOL, the trades add up to 21.3"
            action={<Button size="sm">Add a trade</Button>}
          >
            PnL counts all 24.5 at the average price of the trades.
          </Notice>
          <Notice
            tone="error"
            title="Could not load the portfolio"
            action={<Button size="sm">Try again</Button>}
          >
            The server answered 503.
          </Notice>
        </div>
      </Specimen>
      <Specimen
        title="Source"
        from="SourceRow.tsx"
        note="A source with its last sync. An error is shown in the words of the source and goes away after the next good sync."
      >
        <ul className="max-w-2xl">
          <SourceRow name="Bybit" lastOkAt={TAKEN_AT} error={null}>
            <HistoryProgress label="Trade history" history={LOADING} />
          </SourceRow>
          <SourceRow
            name="Zerion"
            lastOkAt={TAKEN_AT - 3 * HOUR}
            error={{ message: "HTTP 503, retried once" }}
          />
          <SourceRow name="Another source" lastOkAt={null} error={null} />
        </ul>
      </Specimen>
      <Specimen
        title="Badge"
        from="Badge.tsx"
        note="A kind is told by its word, without a colour: a sale is not a loss. The other tones are for the state of the data."
      >
        <div className="flex flex-wrap gap-2">
          <Badge>Manual</Badge>
          <Badge>Loan</Badge>
          <Badge>Reward</Badge>
          <Badge tone="warn">Carried over</Badge>
          <Badge tone="error">Failed</Badge>
          <Badge tone="live">Syncing</Badge>
        </div>
      </Specimen>
      <Specimen
        title="Nothing to show"
        from="Section.tsx"
        note="Says what is missing and how it gets here. A skeleton stands in the size of what is loading, so the screen does not jump."
      >
        <div className="grid items-start gap-6 lg:grid-cols-2">
          <Empty
            title="No addresses yet"
            action={<Button variant="primary">Add an address</Button>}
          >
            Stablecoins in Aave, Morpho and Sky are found by the public address of a wallet.
          </Empty>
          <ValueChart
            label="Portfolio value, one snapshot"
            points={[{ at: TAKEN_AT, value: "1" }]}
          />
          <DataTable
            label="Assets, loading"
            columns={[
              { key: "asset", header: "Asset", text: true, cell: nothing },
              { key: "value", header: "Value", cell: nothing },
              { key: "pnl", header: "PnL", cell: nothing },
            ]}
            rows={[]}
            rowKey={String}
            rowName={String}
            loadingRows={3}
          />
        </div>
      </Specimen>
    </>
  );
}
