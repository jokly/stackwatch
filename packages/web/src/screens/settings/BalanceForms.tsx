import { zodResolver } from "@hookform/resolvers/zod";
import { ChangedBalance, NewBalance } from "@stackwatch/contract/balances";
import { useForm } from "react-hook-form";
import type { Balance } from "../../api/balances.ts";
import { AmountInput, Field, Input } from "../../ui/Field.tsx";
import { FormActions, FormError, submit } from "../shared/form.tsx";

interface FormProps<Sent> {
  onSave: (values: Sent) => Promise<void>;
  onCancel: () => void;
}

export function AddBalanceForm({ onSave, onCancel }: FormProps<NewBalance>) {
  const form = useForm({
    resolver: zodResolver(NewBalance),
    defaultValues: { place: "", asset: "", qty: "" },
  });
  const { errors, isSubmitting } = form.formState;
  return (
    <form noValidate onSubmit={submit(form, onSave)} className="flex flex-col gap-4">
      <Field label="Place" hint="An exchange or a wallet" error={errors.place?.message}>
        <Input {...form.register("place")} placeholder="OKX" />
      </Field>
      <div className="grid grid-cols-2 items-start gap-3">
        <Field label="Coin" error={errors.asset?.message}>
          <Input
            {...form.register("asset")}
            placeholder="BTC"
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
          />
        </Field>
        <Field label="Quantity" error={errors.qty?.message}>
          <AmountInput {...form.register("qty")} />
        </Field>
      </div>
      <FormError title="The balance was not added" message={errors.root?.message} />
      <FormActions action="Add balance" busy={isSubmitting} onCancel={onCancel} />
    </form>
  );
}

interface ChangeBalanceFormProps extends FormProps<ChangedBalance> {
  balance: Balance;
  /** How many balances its place has. */
  inPlace: number;
}

/** Sends only what was changed: the other value may be newer than the one the form has opened with. */
export function ChangeBalanceForm({ balance, inPlace, onSave, onCancel }: ChangeBalanceFormProps) {
  const form = useForm({
    resolver: zodResolver(ChangedBalance),
    defaultValues: { place: balance.place, qty: balance.qty },
  });
  const { errors, isSubmitting, dirtyFields } = form.formState;
  const save = ({ place, qty }: ChangedBalance) =>
    // Nothing changed is the quantity written down again.
    onSave({
      ...(dirtyFields.place && { place }),
      ...((dirtyFields.qty || !dirtyFields.place) && { qty }),
    });
  return (
    <form noValidate onSubmit={submit(form, save)} className="flex flex-col gap-4">
      <Field
        label="Place"
        hint={
          inPlace > 1 ? `This place has ${inPlace} coins: a new name is for all of them` : undefined
        }
        error={errors.place?.message}
      >
        <Input {...form.register("place")} />
      </Field>
      <Field label="Quantity" error={errors.qty?.message}>
        <AmountInput {...form.register("qty")} suffix={balance.asset} />
      </Field>
      <FormError title="The balance was not changed" message={errors.root?.message} />
      <FormActions action="Change" busy={isSubmitting} onCancel={onCancel} />
    </form>
  );
}
