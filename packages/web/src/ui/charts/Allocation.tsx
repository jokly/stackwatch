import { share } from "../../format.ts";
import { cx } from "../cx.ts";
import { Dash, Money } from "../Money.tsx";
import { SERIES_FILL, type Series } from "./series.ts";

export interface Part {
  key: string;
  label: string;
  /** In USD. A loan is negative. */
  value: string;
  /** Of the total after loans: `0.473`. Null when there is no such total to divide. */
  share: string | null;
  series: Series;
  /** Carried over from an earlier snapshot. */
  carried?: boolean;
}

/** An outline: what is owed is not there. */
const LOAN = "border border-ink-soft [--hatch:var(--color-ink-soft)]";

interface AllocationProps {
  /** What is divided: `Allocation by asset`. */
  label: string;
  parts: readonly Part[];
}

/**
 * Parts of the portfolio, the largest first. Shares are of the total after loans, as everywhere
 * in the app, so next to a loan the rest is over 100%. The second bar is what the loans take
 * back, to the same scale and from the same end.
 *
 * The amounts and the shares are shown as they come. They are numbers here only for the order and
 * the lengths of the bars.
 */
export function Allocation({ label, parts }: AllocationProps) {
  const sized = parts
    .map((part) => ({
      ...part,
      owed: Number(part.value) < 0,
      length: Math.abs(Number(part.value)),
    }))
    .filter((part) => part.length > 0)
    .toSorted((a, b) => b.length - a.length);
  const owned = sized.filter((part) => !part.owed);
  const owed = sized.filter((part) => part.owed);
  const owedCarried = owed.some((part) => part.carried);
  const ownedLength = owned.reduce((sum, part) => sum + part.length, 0);
  const owedLength = owed.reduce((sum, part) => sum + part.length, 0);

  return (
    <div>
      {/* The list below says the same in words. */}
      <div aria-hidden className="flex flex-col gap-0.5">
        <div className="flex h-5 gap-0.5 overflow-hidden rounded-mark">
          {owned.map((part) => (
            <div
              key={part.key}
              className={cx("min-w-0.5", SERIES_FILL[part.series], part.carried && "hatch")}
              style={{ flexGrow: part.length, flexBasis: 0 }}
            />
          ))}
        </div>
        {owedLength > 0 && ownedLength > 0 && (
          <div
            className={cx("ml-auto h-1.5 rounded-mark", LOAN, owedCarried && "hatch")}
            style={{ width: `${Math.min(1, owedLength / ownedLength) * 100}%` }}
          />
        )}
      </div>
      <ul aria-label={label} className="num mt-3">
        {[...owned, ...owed].map((part) => (
          <li
            key={part.key}
            className="flex items-center gap-2.5 border-t border-line py-2 first:border-t-0"
          >
            <span
              aria-hidden
              className={cx(
                "size-3 shrink-0 rounded-mark",
                part.owed ? LOAN : SERIES_FILL[part.series],
                part.carried && "hatch",
              )}
            />
            <span className="min-w-0 grow truncate">{part.label}</span>
            <Money value={part.value} carried={part.carried ?? false} />
            <span className="w-14 shrink-0 text-right text-ink-soft">
              {part.share === null ? <Dash /> : share(part.share)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
