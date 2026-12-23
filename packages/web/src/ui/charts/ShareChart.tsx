import { bisector } from "d3-array";
import { dateTime, share } from "../../format.ts";
import { levelsOf, scaleOf } from "./chartScale.ts";
import { cx } from "../cx.ts";
import { Empty } from "../Section.tsx";
import { SERIES_FILL, type Series } from "./series.ts";
import { useReading, useWidth } from "./useChart.ts";

const HEIGHT = 240;
const MARGIN = { top: 48, right: 56, bottom: 28, left: 0 };

const FILL: Record<Series, string> = {
  1: "fill-series-1",
  2: "fill-series-2",
  3: "fill-series-3",
  4: "fill-series-4",
  5: "fill-series-5",
  6: "fill-series-6",
  other: "fill-series-other",
};

export interface SharePoint {
  at: number;
  /** Of each part, in the order of `parts`, as the API gives them: `0.473`, below zero for a debt. */
  shares: readonly string[];
}

interface ShareChartProps {
  /** `Allocation by kind over time`. */
  label: string;
  /** In the order they are stacked, from the bottom. `loan`: an outline, as `Allocation` has it. */
  parts: readonly { label: string; series: Series; loan?: boolean }[];
  /** By time, oldest first. */
  points: readonly SharePoint[];
}

/** What is owed is not there: an outline. */
const markOf = ({ series, loan }: { series: Series; loan?: boolean }) =>
  loan ? "border border-ink-soft" : SERIES_FILL[series];

const byTime = bisector((point: SharePoint) => point.at);

/**
 * How the parts of a whole moved: their shares stacked up to 100%, what is owed below zero, as
 * `Allocation` has it now. Read as `ValueChart` is.
 */
export function ShareChart({ label, parts, points }: ShareChartProps) {
  const [width, measure] = useWidth();
  if (points.length < 2) {
    return (
      <Empty title="Not enough snapshots for a chart">
        It takes two of them in the period. They are taken every hour.
      </Empty>
    );
  }
  return (
    <div ref={measure}>
      <Plot label={label} parts={parts} points={points} width={width} />
      <Legend items={parts.map((part) => ({ mark: markOf(part), label: part.label }))} />
    </div>
  );
}

function Plot({ label, parts, points, width }: ShareChartProps & { width: number }) {
  const right = width - MARGIN.right;
  const bottom = HEIGHT - MARGIN.bottom;
  const shares = points.map((point) => point.shares.map(Number));
  // Each point's ends: what is held stacked up, what is owed stacked down.
  const above = shares.map((one) => one.reduce((sum, value) => sum + Math.max(0, value), 0));
  const below = shares.map((one) => one.reduce((sum, value) => sum + Math.min(0, value), 0));
  const { y, values } = levelsOf(
    [...above, ...below],
    { top: MARGIN.top, bottom },
    { zero: true, marks: "share" },
  );
  const { x, times } = scaleOf(
    points.map(({ at }) => ({ at, value: "0" })),
    { left: MARGIN.left, right, top: MARGIN.top, bottom },
  );
  const last = points.length - 1;
  const [start, end] = [points[0]?.at ?? 0, points[last]?.at ?? 0];
  const { index, handlers } = useReading(points.length, (place) =>
    byTime.center(points, start + ((place - MARGIN.left) / (right - MARGIN.left)) * (end - start)),
  );
  const point = points[index ?? last];
  if (!point) return null;

  /** The band of a part: from the sum of the parts under it to that and itself, on its side. */
  const band = (part: number) => {
    const edges = shares.map((one) => {
      const value = one[part] ?? 0;
      const under = one
        .slice(0, part)
        // A part at zero stays on the parts above zero under it.
        .reduce((sum, other) => sum + ((value >= 0 ? other > 0 : other < 0) ? other : 0), 0);
      return [under, under + value] as const;
    });
    const top = edges.map(
      ([, to], i) =>
        `${i === 0 ? "M" : "L"}${x(points[i]?.at ?? 0).toFixed(1)} ${y(to).toFixed(1)}`,
    );
    const back = edges
      .map(([from], i) => `L${x(points[i]?.at ?? 0).toFixed(1)} ${y(from).toFixed(1)}`)
      .toReversed();
    return `${top.join("")}${back.join("")}Z`;
  };
  const told = parts.flatMap((part, i) => {
    const value = point.shares[i];
    return value && Number(value) !== 0 ? [{ ...part, value }] : [];
  });
  const at = x(point.at);
  return (
    <div className="relative">
      <svg
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index ?? last}
        aria-valuetext={`${dateTime(point.at)}: ${told.map((part) => `${part.label} ${share(part.value)}`).join(", ")}`}
        width={width}
        height={HEIGHT}
        {...handlers}
        className="block max-w-full touch-pan-y rounded-control select-none"
      >
        {parts.map((part, i) => (
          <path
            key={part.label}
            d={band(i)}
            className={part.loan ? "fill-none stroke-ink-soft" : FILL[part.series]}
          />
        ))}
        {values.map((tick) => (
          <g key={tick.at}>
            <line
              x1={MARGIN.left}
              x2={right}
              y1={tick.at}
              y2={tick.at}
              className="stroke-canvas/40"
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
        {times.map((tick) => (
          <text
            key={tick.at}
            x={tick.at}
            y={HEIGHT - 6}
            textAnchor="middle"
            className="num fill-ink-faint text-caption"
          >
            {tick.label}
          </text>
        ))}
        {index !== null && (
          <line
            x1={at}
            x2={at}
            y1={MARGIN.top - 4}
            y2={bottom}
            strokeWidth="1.5"
            className="stroke-ink"
          />
        )}
      </svg>
      {index !== null && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 -translate-x-1/2 text-center whitespace-nowrap"
          style={{ left: `clamp(7rem, ${at}px, calc(100% - 7rem))` }}
        >
          <div className="num text-caption">
            {told.map((part) => (
              <span key={part.label} className="mx-1 inline-flex items-center gap-1">
                <span className={cx("size-2 rounded-full", markOf(part))} />
                {share(part.value)}
              </span>
            ))}
          </div>
          <div className="num text-caption text-ink-soft">{dateTime(point.at)}</div>
        </div>
      )}
    </div>
  );
}

/** The keys of a chart's colours. `mark`: the class of the colour, `bg-lume`. */
function Legend({ items }: { items: { mark: string; label: string }[] }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-caption text-ink-soft">
      {items.map(({ mark, label }) => (
        <li key={label} className="flex items-center gap-1.5">
          <span aria-hidden className={cx("inline-block size-2.5 rounded-mark", mark)} />
          {label}
        </li>
      ))}
    </ul>
  );
}
