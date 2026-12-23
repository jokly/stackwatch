import type { FormEvent } from "react";
import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { wrongFields } from "../../api/refused.ts";
import { Button } from "../../ui/Button.tsx";
import { DialogActions } from "../../ui/Dialog.tsx";
import { Notice } from "../../ui/Notice.tsx";

/**
 * Sends what was filled in. What the server refused stands at its field, as what the schema
 * refused does; anything else, under `FormError`. `send` throws what the request has thrown.
 */
export function submit<Values extends FieldValues, Sent>(
  form: UseFormReturn<Values, unknown, Sent>,
  send: (values: Sent) => Promise<void>,
) {
  const handle = form.handleSubmit(async (values) => {
    try {
      await send(values);
    } catch (error) {
      const known = Object.keys(form.getValues());
      const wrong = Object.entries(wrongFields(error)).filter(([name]) => known.includes(name));
      for (const [i, [name, message]] of wrong.entries())
        form.setError(name as Path<Values>, { message }, { shouldFocus: i === 0 });
      if (wrong.length === 0)
        form.setError("root", {
          message: error instanceof Error ? error.message : "Try again",
        });
    }
  });
  return (event: FormEvent) => void handle(event);
}

/** Above the buttons: what is not about one field. What was filled in stays. */
export function FormError({ title, message }: { title: string; message: string | undefined }) {
  if (message === undefined) return null;
  return (
    <Notice tone="error" title={title}>
      {message}
    </Notice>
  );
}

interface FormActionsProps {
  /** The same verb as in the button that opened it. */
  action: string;
  busy: boolean;
  onCancel: () => void;
}

/** The buttons of a form in a dialog. */
export function FormActions({ action, busy, onCancel }: FormActionsProps) {
  return (
    <DialogActions>
      <Button disabled={busy} onClick={onCancel}>
        Cancel
      </Button>
      <Button type="submit" variant="primary" busy={busy}>
        {action}
      </Button>
    </DialogActions>
  );
}
