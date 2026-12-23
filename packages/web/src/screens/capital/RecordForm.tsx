import { zodResolver } from "@hookform/resolvers/zod";
import { CapitalEntry } from "@stackwatch/contract/capital";
import { Amount } from "@stackwatch/contract/input";
import { useQuery } from "@tanstack/react-query";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { calendarTimes, type CapitalRecord } from "../../api/capital.ts";
import { latestSnapshotQuery } from "../../api/snapshots.ts";
import { dateInput, dateTime } from "../../format.ts";
import { AmountInput, Field, Input } from "../../ui/Field.tsx";
import { FormActions, FormError, submit } from "../shared/form.tsx";

/** An empty field is null: not written down, which is not a zero. */
const Form = z
  .object({
    day: CapitalEntry.shape.day,
    amounts: z.array(
      z.object({
        accountId: z.number(),
        usd: z
          .string()
          .trim()
          .transform((text) => text || null)
          .pipe(Amount.nullable()),
      }),
    ),
  })
  .transform(({ day, amounts }): CapitalEntry => ({ ...calendarTimes(day), amounts }));

interface RecordFormProps {
  now: number;
  /** The one to change; a new one is of today. */
  record?: CapitalRecord;
  /** What the fields start with. */
  amounts: CapitalRecord["amounts"];
  action: string;
  failed: string;
  onSave: (entry: CapitalEntry) => Promise<void>;
  onCancel: () => void;
}

export function RecordForm({
  now,
  record,
  amounts,
  action,
  failed,
  onSave,
  onCancel,
}: RecordFormProps) {
  const today = dateInput(now);
  const form = useForm<z.input<typeof Form>, unknown, CapitalEntry>({
    resolver: zodResolver(Form),
    defaultValues: {
      day: record?.day ?? today,
      amounts: amounts.map(({ accountId, usd }) => ({ accountId, usd: usd ?? "" })),
    },
  });
  const { errors, isSubmitting } = form.formState;
  const day = useWatch({ control: form.control, name: "day" });
  const latest = useQuery(latestSnapshotQuery).data?.snapshot?.takenAt;
  const own = record?.day === day ? record.snapshot.takenAt : undefined;
  const hint = day === today ? latest && aboutToday(latest, own) : own && aboutPast(own);
  return (
    <form noValidate onSubmit={submit(form, onSave)} className="flex flex-col gap-4">
      <Field label="Date" hint={hint || undefined} error={errors.day?.message}>
        <Input type="date" max={today} {...form.register("day")} />
      </Field>
      {amounts.length > 0 && (
        <div>
          <div className="grid grid-cols-2 items-start gap-3">
            {amounts.map(({ accountId, name }, i) => (
              <Field key={accountId} label={name} error={errors.amounts?.[i]?.usd?.message}>
                <AmountInput prefix="$" {...form.register(`amounts.${i}.usd`)} />
              </Field>
            ))}
          </div>
          <p className="mt-2 text-caption text-ink-faint">
            Enter 0 for an account with nothing on it. An empty one counts as not written down.
          </p>
        </div>
      )}
      <FormError title={failed} message={errors.root?.message} />
      <FormActions action={action} busy={isSubmitting} onCancel={onCancel} />
    </form>
  );
}

// Money that moved after the snapshot is in both the crypto and the amounts, or in neither.

/** `own`: the snapshot the record has, when it is of today already. */
const aboutToday = (latest: number, own: number | undefined) =>
  `${
    own && own !== latest
      ? `Saving takes the last snapshot, of ${dateTime(latest)}, not the one this record has: check that the amounts are of now too.`
      : `Crypto is as of ${dateTime(latest)}, the last snapshot.`
  } If you moved money after that, close this and take a new snapshot first (the button at the top of the screen): otherwise that money counts twice or not at all.`;

const aboutPast = (own: number) =>
  `Crypto stays as of ${dateTime(own)}: enter what was on the accounts then.`;
