import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cx } from "./cx.ts";
import type { Option } from "./Select.tsx";

interface SegmentedProps<Value extends string> {
  /** What is chosen: `Period`. Not shown, the options speak for themselves. */
  label: string;
  options: readonly Option<Value>[];
  value: Value;
  onChange: (value: Value) => void;
  /** Takes the whole width, in equal parts: for a form or a phone. */
  stretch?: boolean;
  className?: string;
}

/** An option of a Segmented and a Tab: they look the same. */
export const OPTION =
  "flex h-9 items-center justify-center rounded-control border border-transparent px-3 font-medium text-ink-soft select-none hover:text-ink pointer-coarse:h-11";

/** One of two to five short options, all in sight. More of them, or longer: a Select. */
export function Segmented<Value extends string>({
  label,
  options,
  value,
  onChange,
  stretch = false,
  className,
}: SegmentedProps<Value>) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onValueChange={onChange}
      className={cx(stretch ? "flex" : "inline-flex", "flex-wrap gap-1", className)}
    >
      {options.map((option) => (
        <Radio.Root
          key={option.value}
          value={option.value}
          aria-label={option.label}
          className={cx(
            OPTION,
            "data-checked:border-edge data-checked:bg-control data-checked:text-ink",
            stretch && "grow basis-0",
          )}
        >
          {option.label}
        </Radio.Root>
      ))}
    </RadioGroup>
  );
}
