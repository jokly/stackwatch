import { calendarDay, month } from "../../format.ts";
import { levelsOf } from "./chartScale.ts";
import { cx } from "../cx.ts";
import { Empty } from "../Section.tsx";
import { useReading, useWidth } from "./useChart.ts";

const HEIGHT = 240;
/** Above the plot is the place of the readout, on the right the values, below the dates. */
const MARGIN = { top: 66, right: 56, bottom: 28, left: 0 };

export type BarUnit = "day" | "week" | "month";

export interface Bar {
  /** Its first day, `2026-12-14`: of the calendar, whatever the time zone. */
  day: string;
  /** In USD, as the API gives it: a gain up, a loss down. Null: not known, no bar. */
  value: string | null;
  /** What the readout says of it, as `format.ts` writes it: `+$4.97`. */
  text: string;
  /** Under it: `Exchanges $2.48 · Protocols $1.57`. */
  detail?: string;
}

interface BarChartProps {
  /** `Stablecoin income`. */
  label: string;
  /** What a bar is. */
  unit: BarUnit;
  /** Oldest first. */
  bars: readonly Bar[];
}

const parse = (day: string) => Date.parse(`${day}T00:00`);
/** `Dec 14`, `Dec 2026`. */
const short = (unit: BarUnit, day: string) =>
  unit === "month" ? month(parse(day)) : calendarDay(day).replace(/, \d+$/, "");
/** `Dec 14, 2026`, `Week of Dec 14, 2026`, `Dec 2026`. */
export const barName = (unit: BarUnit, day: string) =>
  unit === "month" ? month(parse(day)) : `${unit === "week" ? "Week of " : ""}${calendarDay(day)}`;

/** A bar a day, a week or a month, read as `ValueChart` is: by a pointer, a finger or the keys. */
export function BarChart({ label, unit, bars }: BarChartProps) {
  const [width, measure] = useWidth();
  if (bars.length === 0) return <Empty title="Nothing in this period" />;
  return (
    <div ref={measure}>
      <Plot label={label} unit={unit} bars={bars} width={width} />
    </div>
  );
}

const block = (top: number, end: number) => ({
  y: Math.min(top, end),
  // A bar of almost nothing is still seen.
  height: Math.max(1, Math.abs(end - top)),
});

function Plot({ label, unit, bars, width }: BarChartProps & { width: number }) {
  const right = width - MARGIN.right;
  const bottom = HEIGHT - MARGIN.bottom;
  const band = (right - MARGIN.left) / bars.length;
  const { y, values } = levelsOf(
    bars.map(({ value }) => Number(value ?? 0)),
    { top: MARGIN.top, bottom },
    { zero: true },
  );
  const last = bars.length - 1;
  const { index, handlers } = useReading(bars.length, (x) =>
    Math.min(last, Math.max(0, Math.floor((x - MARGIN.left) / band))),
  );
  const shown = index ?? last;
  const bar = bars[shown];
  if (!bar) return null;

  const x = (i: number) => MARGIN.left + band * i;
  // A gap between the bars, and none thinner than a line.
  const thick = Math.max(2, band * (bars.length > 20 ? 0.7 : 0.6));
  const zero = y(0);
  /** A label every so many bars, so that they do not run into each other. */
  const every = Math.ceil(bars.length / Math.max(2, Math.floor((right - MARGIN.left) / 76)));

  const center = x(shown) + band / 2;
  return (
    <div className="relative">
      <svg
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={shown}
        aria-valuetext={`${barName(unit, bar.day)}: ${bar.text}${bar.detail ? `, ${bar.detail}` : ""}`}
        width={width}
        height={HEIGHT}
        {...handlers}
        className="block max-w-full touch-pan-y rounded-control select-none"
      >
        {values.map((tick) => (
          <g key={tick.at}>
            <line
              x1={MARGIN.left}
              x2={right}
              y1={tick.at}
              y2={tick.at}
              className={tick.at === zero ? "stroke-edge" : "stroke-line"}
            />
            <text
              x={width}
              y={tick.at}
              dy="0.35em"
              textAnchor="end"
              className="num fill-ink-faint text-caption"
            >
              {tick.label}
            </text>
          </g>
        ))}
        {bars.map(({ day }, i) =>
          (last - i) % every === 0 ? (
            <text
              key={day}
              x={x(i) + band / 2}
              y={HEIGHT - 6}
              textAnchor="middle"
              className="num fill-ink-faint text-caption"
            >
              {short(unit, day)}
            </text>
          ) : null,
        )}
        {index !== null && (
          <rect
            x={x(shown)}
            y={MARGIN.top - 4}
            width={band}
            height={bottom - MARGIN.top + 4}
            className="fill-ink/8"
          />
        )}
        {bars.map(({ day, value }, i) => {
          const change = Number(value ?? 0);
          return change === 0 ? null : (
            <rect
              key={day}
              x={x(i) + (band - thick) / 2}
              width={thick}
              rx="1.5"
              {...block(y(change), zero)}
              className={change > 0 ? "fill-gain" : "fill-loss"}
            />
          );
        })}
      </svg>
      {index !== null && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 -translate-x-1/2 text-center whitespace-nowrap"
          style={{ left: `clamp(6rem, ${center}px, calc(100% - 6rem))` }}
        >
          <div
            className={cx(
              "num font-semibold",
              bar.value !== null && (Number(bar.value) < 0 ? "text-loss" : "text-gain"),
            )}
          >
            {bar.text}
          </div>
          {bar.detail && <div className="num text-caption text-ink-soft">{bar.detail}</div>}
          <div className="num text-caption text-ink-soft">{barName(unit, bar.day)}</div>
        </div>
      )}
    </div>
  );
}
