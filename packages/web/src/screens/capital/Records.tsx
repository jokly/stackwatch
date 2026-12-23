import type { Capital } from "@stackwatch/contract/capital";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { type CapitalEdit, type CapitalRecord, useEditCapital } from "../../api/capital.ts";
import { calendarDay } from "../../format.ts";
import { Button, IconButton } from "../../ui/Button.tsx";
import { type Column, DataTable } from "../../ui/DataTable.tsx";
import { ConfirmDialog, Dialog } from "../../ui/Dialog.tsx";
import { Hint } from "../../ui/Hint.tsx";
import { Change, Money } from "../../ui/Money.tsx";
import { Empty, Section } from "../../ui/Section.tsx";
import { useToast } from "../../ui/Toaster.tsx";
import { WRITE_TRANSFERS } from "../shared/advice.ts";
import { whyInexact } from "./inexact.ts";
import { RecordForm } from "./RecordForm.tsx";

const nameOf = ({ day }: CapitalRecord) => calendarDay(day);

const COLUMNS: Column<CapitalRecord>[] = [
  {
    key: "date",
    header: "Date",
    text: true,
    cell: (record) => {
      const reasons = whyInexact(record);
      return (
        <span className="inline-flex items-center gap-1">
          {nameOf(record)}
          {reasons.length > 0 && (
            <Hint about={`what is inexact on ${nameOf(record)}`} warn>
              <ul className="flex flex-col gap-1.5">
                {reasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </Hint>
          )}
        </span>
      );
    },
  },
  {
    key: "capital",
    header: "Capital",
    cell: ({ capitalUsd, snapshot }) => <Money value={capitalUsd} carried={snapshot.partial} />,
  },
  {
    key: "change",
    header: "Change",
    detail: true,
    hint: (
      <Hint about="the change">
        Capital less the capital of the record before. Coins, Stables and Saved are its parts.
      </Hint>
    ),
    cell: ({ change }) => <Change value={change?.changeUsd ?? null} />,
  },
  {
    key: "coins",
    header: "Coins",
    detail: true,
    hint: (
      <Hint about="what the coins brought">
        How much the total PnL of your coins has moved since the record before: what you sold and
        what you hold.
      </Hint>
    ),
    cell: ({ change }) => <Change value={change?.coinsUsd ?? null} />,
  },
  {
    key: "stables",
    header: "Stables",
    detail: true,
    hint: (
      <Hint about="what the stablecoins brought">
        What your deposits in stablecoins have earned since the record before. {WRITE_TRANSFERS}
      </Hint>
    ),
    cell: ({ change }) => <Change value={change?.stablesUsd ?? null} />,
  },
  {
    key: "saved",
    header: "Saved",
    hint: (
      <Hint about="what is saved">
        The rest of the change: what you earned less what you spent. Network and withdrawal fees get
        in here too, and so do all gains and losses of coins that no trade has bought.
      </Hint>
    ),
    cell: ({ change }) => <Change value={change?.savedUsd ?? null} />,
  },
];

/** What is open: the record stays while its dialog goes away. */
type Open = { what: "add" | "change" | "delete" | null; record?: CapitalRecord; now: number };

export function Records({ accounts, records }: Capital) {
  const [{ what, record, now }, setOpen] = useState<Open>({ what: null, now: 0 });
  const { mutateAsync, isPending } = useEditCapital();
  const toast = useToast();

  const closed: Open = { what: null, now, ...(record && { record }) };
  // Closed halfway, a dialog would not say how it ended.
  const close = () => {
    if (!isPending) setOpen(closed);
  };
  async function save(edit: CapitalEdit, done: string) {
    await mutateAsync(edit);
    setOpen(closed);
    toast.done(done);
  }
  const open = (next: Omit<Open, "now">) => setOpen({ ...next, now: Date.now() });

  const last = records[0]?.amounts ?? [];
  return (
    <Section
      title="Records"
      actions={
        <Button variant="primary" icon={Plus} onClick={() => open({ what: "add" })}>
          Add record
        </Button>
      }
    >
      {records.length === 0 ? (
        <Empty title="No records yet">
          Add the accounts where you keep money besides crypto, then write down what is on them.
          Once a month is enough: the second record shows how much you saved.
        </Empty>
      ) : (
        <DataTable
          label="Records"
          columns={COLUMNS}
          rows={records}
          rowKey={({ id }) => String(id)}
          rowName={nameOf}
          rowAction={(row) => (
            <>
              <IconButton
                icon={Pencil}
                label={`Change ${nameOf(row)}`}
                onClick={() => open({ what: "change", record: row })}
              />
              <IconButton
                icon={Trash2}
                label={`Delete ${nameOf(row)}`}
                onClick={() => open({ what: "delete", record: row })}
              />
            </>
          )}
        />
      )}
      <Dialog
        open={what === "add"}
        onOpenChange={close}
        title="Add a record"
        description="What is on each account on this day, in USD. Crypto comes from the last snapshot of the day."
      >
        <RecordForm
          now={now}
          amounts={accounts.map(({ id, name }) => ({
            accountId: id,
            name,
            usd: last.find(({ accountId }) => accountId === id)?.usd ?? null,
          }))}
          action="Add record"
          failed="The record was not added"
          onSave={(added) => save({ addRecord: added }, "Record added")}
          onCancel={close}
        />
      </Dialog>
      {record && (
        <>
          <Dialog
            open={what === "change"}
            onOpenChange={close}
            title={`Change ${nameOf(record)}`}
            description="The records around it are counted again."
          >
            <RecordForm
              now={now}
              record={record}
              amounts={record.amounts}
              action="Change"
              failed="The record was not changed"
              onSave={(to) => save({ changeRecord: record, to }, "Record changed")}
              onCancel={close}
            />
          </Dialog>
          <ConfirmDialog
            open={what === "delete"}
            onOpenChange={close}
            title={`Delete ${nameOf(record)}?`}
            description="Its amounts are nowhere else and cannot be brought back. The record after it is counted from the one before."
            action="Delete"
            busy={isPending}
            onConfirm={() =>
              void save({ deleteRecord: record }, "Record deleted").catch((error: Error) => {
                setOpen(closed);
                toast.failed("The record was not deleted", error.message);
              })
            }
          />
        </>
      )}
    </Section>
  );
}
