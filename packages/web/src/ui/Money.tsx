import { money, moneyChange, NONE, percentChange } from "../format.ts";
import { cx } from "./cx.ts";

/** In place of a number there is none of. Never a zero: zero is a number. */
export function Dash() {
  return <span className="text-ink-faint">{NONE}</span>;
}

interface MoneyProps {
  /** As the API gives it: `48217.364`. */
  value: string;
  /** `hero` is the one number a screen starts with; `figure` a number next to it in weight. */
  size?: "inline" | "hero" | "figure";
  /** Carried over from an earlier snapshot. */
  carried?: boolean;
}

const SIZES = {
  inline: "",
  figure: "text-figure font-medium font-stretch-semi-expanded",
  hero: "text-hero font-medium font-stretch-expanded",
};

/** An amount in USD. A large one is read by its whole dollars: the rest steps back. */
export function Money({ value, size = "inline", carried = false }: MoneyProps) {
  const text = money(value);
  const className = cx(SIZES[size], carried && "carried", "whitespace-nowrap");
  const parts = size === "inline" ? null : /^(\D*)(.*)(\.\d\d)$/.exec(text);
  return (
    <span className={className}>
      {parts ? (
        <>
          <span className="text-ink-faint">{parts[1]}</span>
          {parts[2]}
          <span className="text-ink-faint">{parts[3]}</span>
        </>
      ) : (
        text
      )}
      {carried && <span className="sr-only">, carried over</span>}
    </span>
  );
}

interface ChangeProps {
  /** Null when there is nothing to compare with. */
  value: string | null;
  /** `percent` takes a ratio: `0.0412` is 4.12%. */
  as?: "money" | "percent";
}

/** A gain or a loss: a sign first, then a colour. What rounds to zero has neither. */
export function Change({ value, as = "money" }: ChangeProps) {
  if (value === null) return <Dash />;
  const text = as === "money" ? moneyChange(value) : percentChange(value);
  const tone = text.startsWith("+")
    ? "text-gain"
    : text.startsWith("−")
      ? "text-loss"
      : "text-ink-soft";
  return <span className={cx("whitespace-nowrap", tone)}>{text}</span>;
}
