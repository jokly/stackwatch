import { zodResolver } from "@hookform/resolvers/zod";
import { NewTrade } from "@stackwatch/contract/trades";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Controller, type UseFormReturn, useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { useAddTrade } from "../../api/trades.ts";
import { dateTimeInput } from "../../format.ts";
import { Button } from "../../ui/Button.tsx";
import { Dialog } from "../../ui/Dialog.tsx";
import { AmountInput, Field, Input } from "../../ui/Field.tsx";
import { Segmented } from "../../ui/Segmented.tsx";
import { useToast } from "../../ui/Toaster.tsx";
import { FormActions, FormError, submit } from "../shared/form.tsx";

const SIDES = [
  { value: "buy", label: "Buy" },
  { value: "sell", label: "Sell" },
  { value: "reward", label: "Reward" },
] as const;
const FEE_IN = [
  { value: "usd", label: "USD" },
  { value: "coin", label: "Coin" },
] as const;

const [Traded, Rewarded] = NewTrade.options;
/** The field of a date gives text, in the browser's time zone. */
const At = z
  .string()
  .transform((text) => Date.parse(text))
  .pipe(Traded.shape.at);
/** A reward leaves the price and the fee out, whatever is in their hidden fields. */
const Form = z.discriminatedUnion("side", [Traded.extend({ at: At }), Rewarded.extend({ at: At })]);
type FormFields = z.input<typeof Form>;

/** The button and the form it opens. */
export function AddTrade() {
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(0);
  const { mutateAsync, isPending } = useAddTrade();
  const toast = useToast();

  async function add(trade: NewTrade) {
    await mutateAsync(trade);
    setOpen(false);
    toast.done(trade.side === "reward" ? "Reward added" : "Trade added");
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
        Add trade
      </Button>
      <Dialog
        open={open}
        // Closed halfway, it would not say how it ended.
        onOpenChange={(next) => {
          if (!isPending) setOpen(next);
        }}
        title="Add a trade"
        description="One your exchanges did not bring, or a coin that came for nothing: Launchpool, an airdrop. The interest an exchange pays is counted by itself. It changes the average price and the PnL, not a balance."
      >
        <TradeForm now={now} onAdd={add} onCancel={() => setOpen(false)} />
      </Dialog>
    </>
  );
}

interface TradeFormProps {
  now: number;
  onAdd: (trade: NewTrade) => Promise<void>;
  onCancel: () => void;
}

function TradeForm({ now, onAdd, onCancel }: TradeFormProps) {
  const form = useForm<FormFields, unknown, NewTrade>({
    resolver: zodResolver(Form),
    defaultValues: {
      asset: "",
      side: "buy",
      qty: "",
      priceUsd: "",
      fee: "0",
      feeIn: "usd",
      at: dateTimeInput(now),
    },
  });
  const { control, register } = form;
  const { errors, isSubmitting } = form.formState;
  const isReward = useWatch({ control, name: "side" }) === "reward";

  return (
    <form noValidate onSubmit={submit(form, onAdd)} className="flex flex-col gap-4">
      <Controller
        control={control}
        name="side"
        render={({ field: { value, onChange } }) => (
          <Segmented label="Side" options={SIDES} value={value} onChange={onChange} stretch />
        )}
      />
      <Field label="Coin" error={errors.asset?.message}>
        <Input
          {...register("asset")}
          placeholder="BTC"
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
        />
      </Field>
      <div className="grid grid-cols-2 items-start gap-3">
        <Field label="Quantity" error={errors.qty?.message}>
          <AmountInput {...register("qty")} />
        </Field>
        {!isReward && <Paid form={form} />}
      </div>
      <Field label="Date" error={errors.at?.message}>
        <Input type="datetime-local" {...register("at")} />
      </Field>
      <FormError title="The trade was not added" message={errors.root?.message} />
      <FormActions action="Add trade" busy={isSubmitting} onCancel={onCancel} />
    </form>
  );
}

/** The price and the fee: a reward has neither. */
function Paid({ form }: { form: UseFormReturn<FormFields, unknown, NewTrade> }) {
  const { control, register, formState } = form;
  // `formState.errors` has only the fields of both kinds.
  const errorOf = (name: "priceUsd" | "fee") => form.getFieldState(name, formState).error?.message;
  return (
    <>
      <Field label="Price" error={errorOf("priceUsd")}>
        <AmountInput {...register("priceUsd")} prefix="$" />
      </Field>
      <Field label="Fee" error={errorOf("fee")}>
        <AmountInput {...register("fee")} />
      </Field>
      <Field label="Fee paid in">
        <Controller
          control={control}
          name="feeIn"
          render={({ field: { value, onChange } }) => (
            <Segmented
              label="Fee paid in"
              options={FEE_IN}
              value={value}
              onChange={onChange}
              stretch
            />
          )}
        />
      </Field>
    </>
  );
}
