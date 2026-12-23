import { useState } from "react";
import { PageHeader } from "../ui/AppShell.tsx";
import { Allocation } from "../ui/charts/Allocation.tsx";
import { Button } from "../ui/Button.tsx";
import { Change, Money } from "../ui/Money.tsx";
import { Notice } from "../ui/Notice.tsx";
import { Empty, Section, Skeleton, Stat } from "../ui/Section.tsx";
import { Segmented } from "../ui/Segmented.tsx";
import { SnapshotStatus } from "../ui/Snapshot.tsx";
import { ValueChart } from "../ui/charts/ValueChart.tsx";
import { BY_ASSET, BY_PLACE, changeOver, historyOf, PERIODS, TAKEN_AT, TOTAL } from "./demo.ts";
import type { Period } from "./demo.ts";

const STATES = [
  { value: "fresh", label: "Fresh" },
  { value: "partial", label: "Partial" },
  { value: "loading", label: "Loading" },
  { value: "empty", label: "Empty" },
] as const;
type State = (typeof STATES)[number]["value"];

/** The parts put together the way the overview will use them. */
export function Together() {
  const [state, setState] = useState<State>("fresh");
  const [refreshing, setRefreshing] = useState(false);

  function refresh() {
    setRefreshing(true);
    setTimeout(() => setRefreshing(false), 1500);
  }

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-control bg-panel px-4 py-3">
        <p className="max-w-prose text-ink-soft">
          The design system of stackwatch, on made-up data. This is how the parts work together.
        </p>
        <Segmented
          label="State of the example"
          options={STATES}
          value={state}
          onChange={setState}
        />
      </div>
      <PageHeader title="Overview">
        {state === "loading" ? (
          <Skeleton className="h-9 w-40" />
        ) : (
          <SnapshotStatus
            takenAt={state === "empty" ? null : TAKEN_AT}
            partial={state === "partial"}
            refreshing={refreshing}
            onRefresh={refresh}
          />
        )}
      </PageHeader>
      {state === "empty" ? (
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
      ) : state === "loading" ? (
        <Loading />
      ) : (
        <Loaded partial={state === "partial"} />
      )}
    </>
  );
}

function Loaded({ partial }: { partial: boolean }) {
  const [period, setPeriod] = useState<Period>("1W");
  const earned = [
    { label: "Earned 24h", ...changeOver(1) },
    { label: "Earned 7d", ...changeOver(7) },
    { label: "Earned 30d", ...changeOver(30) },
  ];
  return (
    <>
      {partial && (
        <div className="mb-6">
          <Notice tone="warn" title="Zerion did not answer, the last values are carried over">
            Aave, Morpho and Sky are as of the snapshot before. Such values have a dotted line.
          </Notice>
        </div>
      )}
      <Money value={TOTAL} size="hero" />
      <div className="mt-4 grid grid-cols-3 gap-x-4 sm:flex sm:gap-x-12">
        {earned.map(({ label, value, ratio }) => (
          <Stat key={label} label={label} note={<Change value={ratio} as="percent" />}>
            <Change value={value} />
          </Stat>
        ))}
      </div>
      <ValueChart label="Portfolio value" points={historyOf(period)} />
      <Segmented
        label="Period"
        options={PERIODS}
        value={period}
        onChange={setPeriod}
        className="mt-3"
      />
      <div className="mt-12 grid gap-x-12 gap-y-10 md:grid-cols-2">
        <Section title="By asset">
          <Allocation label="Allocation by asset" parts={BY_ASSET} />
        </Section>
        <Section title="By place">
          <Allocation
            label="Allocation by place"
            parts={BY_PLACE.map((part) => ({
              ...part,
              carried: partial && part.key !== "Bybit" && part.key !== "Manual",
            }))}
          />
        </Section>
      </div>
    </>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Loading the overview">
      <Skeleton className="h-14 w-72" />
      <div className="mt-6 mb-8 flex gap-10">
        <Skeleton className="h-12 w-24" />
        <Skeleton className="h-12 w-24" />
        <Skeleton className="h-12 w-24" />
      </div>
      <Skeleton className="h-70 w-full" />
    </div>
  );
}
