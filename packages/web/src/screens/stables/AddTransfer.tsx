import { zodResolver } from "@hookform/resolvers/zod";
import { NewTransfer } from "@stackwatch/contract/transfers";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import type { StableDeposit } from "../../api/stables.ts";
import { useAddTransfer } from "../../api/transfers.ts";
import { dateTimeInput } from "../../format.ts";
import { Button } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { AmountInput, Field, Input } from "../../ui/Field.tsx";
import { Segmented } from "../../ui/Segmented.tsx";
import { Select } from "../../ui/Select.tsx";
import { useToast } from "../../ui/Toaster.tsx";
import { FormActions, FormError, submit } from "../shared/form.tsx";

const DIRECTIONS = [
  { value: "in", label: "Put in" },
  { value: "out", label: "Taken out" },
] as const;

type Deposits = [StableDeposit, ...StableDeposit[]];

/** The button and the form it opens. */
export function AddTransfer({ deposits }: { deposits: Deposits }) {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(0);
  const { mutateAsync, isPending } = useAddTransfer();
  const toast = useToast();

  async function add(transfer: NewTransfer) {
    await mutateAsync(transfer);
    setOpen(false);
    toast.done("Transfer added");
  }

  return (
    <>
      <Button
        variant="primary"
        icon={Plus}
        onClick={() => {
          setNow(Date.now());
          setOpen(true);
        }}
      >
        Add transfer
      </Button>
      <Dialog
        open={open}
        // Closed halfway, it would not say how it ended.
        onOpenChange={(next) => {
          if (!isPending) setOpen(next);
        }}
        title="Add a transfer"
        description="What you added to a deposit or took out, so that it does not count as income. The first amount of a new deposit needs no record."
      >
        <TransferForm deposits={deposits} now={now} onAdd={add} onCancel={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

const keyOf = ({ accountId, protocol, asset }: NewTransfer["deposit"]) =>
  JSON.stringify([accountId, protocol, asset]);

/** The deposit is chosen by its key, the field of a date gives text in the browser's time zone. */
const formOf = (deposits: Deposits) =>
  NewTransfer.extend({
    deposit: z.string().transform((key, context) => {
      const chosen = deposits.find((deposit) => keyOf(deposit) === key);
      if (chosen)
        return { accountId: chosen.accountId, protocol: chosen.protocol, asset: chosen.asset };
      context.addIssue({ code: "custom", message: "Choose a deposit" });
      return z.NEVER;
    }),
    at: z
      .string()
      .transform((text) => Date.parse(text))
      .pipe(NewTransfer.shape.at),
  });
type FormFields = z.input<ReturnType<typeof formOf>>;

interface TransferFormProps {
  deposits: Deposits;
  now: number;
  onAdd: (transfer: NewTransfer) => Promise<void>;
  onCancel: () => void;
}

function TransferForm({ deposits, now, onAdd, onCancel }: TransferFormProps) {
  const form = useForm<FormFields, unknown, NewTransfer>({
    resolver: zodResolver(formOf(deposits)),
    defaultValues: {
      deposit: keyOf(deposits[0]),
      direction: "in",
      qty: "",
      at: dateTimeInput(now),
    },
  });
  const { control, register } = form;
  const { errors, isSubmitting } = form.formState;
  const key = useWatch({ control, name: "deposit" });
  const chosen = deposits.find((deposit) => keyOf(deposit) === key);

  return (
    <form noValidate onSubmit={submit(form, onAdd)} className="flex flex-col gap-4">
      <Controller
        control={control}
        name="direction"
        render={({ field: { value, onChange } }) => (
          <Segmented
            label="Direction"
            options={DIRECTIONS}
            value={value}
            onChange={onChange}
            stretch
          />
        )}
      />
      <Field label="Deposit" error={errors.deposit?.message}>
        <Controller
          control={control}
          name="deposit"
          render={({ field: { value, onChange } }) => (
            <Select
              options={deposits.map((deposit) => ({
                value: keyOf(deposit),
                label: `${deposit.asset} in ${deposit.protocol}, ${deposit.account}`,
              }))}
              value={value}
              onChange={onChange}
            />
          )}
        />
      </Field>
      <Field label="Amount" error={errors.qty?.message}>
        <AmountInput {...register("qty")} {...(chosen && { suffix: chosen.paidIn })} />
      </Field>
      <Field
        label="Date"
        hint="When you moved the money, not when you write it down"
        error={errors.at?.message}
      >
        <Input type="datetime-local" {...register("at")} />
      </Field>
      <FormError title="The transfer was not added" message={errors.root?.message} />
      <FormActions action="Add transfer" busy={isSubmitting} onCancel={onCancel} />
    </form>
  );
}
