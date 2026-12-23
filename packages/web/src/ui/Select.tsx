import { Select as Base } from "@base-ui/react/select";
import { Check, ChevronsUpDown } from "lucide-react";
import { cx } from "./cx.ts";

export interface Option<Value extends string> {
  value: Value;
  label: string;
}

interface SelectProps<Value extends string> {
  options: readonly Option<Value>[];
  value: Value | null;
  onChange: (value: Value) => void;
  /** Shown inside the control, for a filter. In a Field leave it out: the Field has the label. */
  label?: string;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function Select<Value extends string>({
  options,
  value,
  onChange,
  label,
  placeholder = "Choose",
  disabled = false,
  className,
}: SelectProps<Value>) {
  return (
    <Base.Root
      items={options}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
    >
      <Base.Trigger
        aria-label={label}
        className={cx(
          "flex h-9 min-w-0 items-center gap-2 rounded-control border border-edge bg-canvas pr-2 pl-3 text-left hover:bg-control data-disabled:opacity-55 data-invalid:border-loss pointer-coarse:h-11",
          className,
        )}
      >
        {label !== undefined && <span className="shrink-0 text-ink-faint">{label}</span>}
        <Base.Value
          placeholder={placeholder}
          className="min-w-0 grow truncate data-placeholder:text-ink-faint"
        />
        <Base.Icon className="shrink-0 text-ink-faint">
          <ChevronsUpDown aria-hidden className="size-4" />
        </Base.Icon>
      </Base.Trigger>
      <Base.Portal>
        <Base.Positioner
          sideOffset={4}
          alignItemWithTrigger={false}
          className="z-30 outline-hidden select-none"
        >
          {/* No fade: the focus comes back only after it, and a Tab before that loses the focus. */}
          <Base.Popup className="min-w-(--anchor-width) rounded-control bg-control p-1 shadow-float">
            <Base.List className="max-h-(--available-height) overflow-y-auto outline-hidden">
              {options.map((option) => (
                <Base.Item
                  key={option.value}
                  value={option.value}
                  className="flex items-center gap-2 rounded-[4px] py-1.5 pr-3 pl-2 outline-hidden data-highlighted:bg-ink data-highlighted:text-canvas pointer-coarse:py-3"
                >
                  <span className="size-4 shrink-0">
                    <Base.ItemIndicator>
                      <Check aria-hidden className="size-4" />
                    </Base.ItemIndicator>
                  </span>
                  <Base.ItemText>{option.label}</Base.ItemText>
                </Base.Item>
              ))}
            </Base.List>
          </Base.Popup>
        </Base.Positioner>
      </Base.Portal>
    </Base.Root>
  );
}
