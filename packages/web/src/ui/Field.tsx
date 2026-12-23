import { Field as Base } from "@base-ui/react/field";
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx.ts";

interface FieldProps {
  label: string;
  /** What to enter, when the label does not say it. An error takes its place. */
  hint?: string | undefined;
  error?: string | undefined;
  /** An Input or a Select. */
  children: ReactNode;
  className?: string;
}

export function Field({ label, hint, error, children, className }: FieldProps) {
  return (
    <Base.Root
      invalid={error !== undefined}
      className={cx("flex min-w-0 flex-col gap-1.5", className)}
    >
      <Base.Label className="font-medium">{label}</Base.Label>
      {children}
      {error !== undefined ? (
        <Base.Error match className="flex gap-1.5 text-caption text-loss">
          <CircleAlert aria-hidden className="mt-px size-4 shrink-0" />
          {error}
        </Base.Error>
      ) : (
        hint !== undefined && (
          <Base.Description className="text-caption text-ink-faint">{hint}</Base.Description>
        )
      )}
    </Base.Root>
  );
}

type InputProps = Omit<Base.Control.Props, "className" | "style" | "render" | "size" | "prefix"> & {
  /** Before the value: `$`. */
  prefix?: string;
  /** After the value: `BTC`. */
  suffix?: string;
};

/** An amount or a quantity goes into an `AmountInput`. */
export function Input({ prefix, suffix, ...props }: InputProps) {
  return (
    <div className="flex h-9 items-center gap-2 rounded-control border border-edge bg-canvas px-3 has-data-disabled:opacity-55 has-data-invalid:border-loss has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-lume pointer-coarse:h-11">
      {prefix !== undefined && <span className="text-ink-faint">{prefix}</span>}
      {/* 16px under a finger: iOS zooms the page into a smaller field. */}
      <Base.Control
        {...props}
        className="h-full w-full min-w-0 bg-transparent outline-none placeholder:text-ink-faint pointer-coarse:text-[1rem]"
      />
      {suffix !== undefined && <span className="text-ink-faint">{suffix}</span>}
    </div>
  );
}

/**
 * A number as text, not `type="number"`: a quantity of a coin has more digits than a JS number
 * keeps. The keyboard of a phone has a comma where the country writes one: it becomes a point at
 * once, in sight. Not a pasted one: 65,000 copied from an exchange is not 65.
 */
export function AmountInput({ onChange, ...props }: Omit<InputProps, "type" | "inputMode">) {
  return (
    <Input
      inputMode="decimal"
      autoComplete="off"
      placeholder="0.00"
      {...props}
      onChange={(event) => {
        const input = event.currentTarget;
        if ((event.nativeEvent as InputEvent).data === ",") {
          const caret = input.selectionStart;
          input.value = input.value.replaceAll(",", ".");
          input.setSelectionRange(caret, caret);
        }
        onChange?.(event);
      }}
    />
  );
}
