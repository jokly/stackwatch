import { bisector } from "d3-array";
import { useId } from "react";
import { date, dateTime, NONE, percentChange } from "../../format.ts";
import { Carried } from "./Carried.tsx";
import { levelsOf, runsOf, scaleOf, type ValuePoint } from "./chartScale.ts";
import { Empty } from "../Section.tsx";
import { useReading, useWidth } from "./useChart.ts";

const HEIGHT = 280;
const MARGIN = { top: 12, right: 56, bottom: 28, left: 0 };
/** Room for the names at the ends of the lines; on a phone the names above are enough. */
const NAMES = { room: 76, from: 560, gap: 16 };

const COLOUR = {
  ink: { stroke: "stroke-ink", fill: "fill-ink" },
  1: { stroke: "stroke-series-1", fill: "fill-series-1" },
  2: { stroke: "stroke-series-2", fill: "fill-series-2" },
  4: { stroke: "stroke-series-4", fill: "fill-series-4" },
} as const;

export interface Line {
  label: string;
  /** `ink`: the one the others are compared with, thicker. */
  colour: keyof typeof COLOUR;
  /** Of the snapshots: dotted where a part of one was carried over. */
  measured?: boolean;
}
export interface LinePoint {
  at: number;
  /** Of each line, in the order of `lines`, as the API gives them: `0.05` is 5% up. Null: not known. */
  values: readonly (string | null)[];
  /** A source did not answer: a part was carried over. */
  partial?: boolean;
  /** The lines that start anew here, by their place in `lines`: a gap before the point. */
  breaks?: readonly number[];
}

interface LineChartProps {
  /** `Performance`. */
  label: string;
  /** The one that matters most first: it is drawn over the others. */
  lines: readonly Line[];
  /** By time, oldest first. */
  points: readonly LinePoint[];
}

const byTime = bisector((point: LinePoint) => point.at);
const widthOf = ({ colour }: Line) => (colour === "ink" ? 3 : 2);
const told = (value: string | null | undefined) => (value ? percentChange(value) : NONE);

/**
 * How several things grew from the same start, in percents. The names above tell the whole period,
 * or the point that is read as in `ValueChart`.
 */
export function LineChart({ label, lines, points }: LineChartProps) {
  const [width, measure] = useWidth();
  if (points.length < 2) {
    return (
      <Empty title="Not enough snapshots for a line">
        It takes two of them in the period. They are taken every hour.
      </Empty>
    );
  }
  return (
    <div ref={measure}>
      <Plot label={label} lines={lines} points={points} width={width} />
      {points.some((point) => point.partial) && <Carried stroke="stroke-ink" />}
    </div>
  );
}

/** The parts of one line without a gap in them. A point that is not known is passed over. */
function partsOf(points: readonly LinePoint[], nth: number, measured: boolean): ValuePoint[][] {
  const parts: ValuePoint[][] = [];
  for (const { at, values, partial = false, breaks = [] } of points) {
    const value = values[nth];
    if (value == null) continue;
    const point = { at, value, partial: measured && partial };
    const last = parts.at(-1);
    if (last && !breaks.includes(nth)) last.push(point);
    else parts.push([point]);
  }
  return parts;
}

/**
 * Names closer than the gap move apart, half of it each, in the order of the lines' ends, and none
 * out of the plot.
 */
function apart<Name extends { y: number }>(names: Name[], bottom: number): Name[] {
  const placed = names.toSorted((a, b) => a.y - b.y).map((name) => ({ ...name }));
  // Each round leaves a part of what there is to move: for four names these are more than enough.
  for (let round = 0; round < 40; round++)
    for (const [i, name] of placed.entries()) {
      const above = placed[i - 1];
      const missing = above ? NAMES.gap - (name.y - above.y) : 0;
      if (above && missing > 0) {
        above.y = Math.max(MARGIN.top, above.y - missing / 2);
        name.y += missing / 2;
      }
      name.y = Math.min(bottom, Math.max(MARGIN.top, name.y));
    }
  return placed;
}

function Plot({ label, lines, points, width }: LineChartProps & { width: number }) {
  const id = useId();
  const named = width >= NAMES.from;
  const right = width - MARGIN.right - (named ? NAMES.room : 0);
  const bottom = HEIGHT - MARGIN.bottom;
  const { y, values } = levelsOf(
    points.flatMap((point) => point.values.flatMap((value) => (value ? Number(value) : []))),
    { top: MARGIN.top, bottom },
    { zero: true, marks: "change" },
  );
  const flat = points.map(({ at, partial = false }) => ({ at, value: "0", partial }));
  const { x, times } = scaleOf(flat, { left: MARGIN.left, right, top: MARGIN.top, bottom });
  const last = points.length - 1;
  const [start, end] = [points[0]?.at ?? 0, points[last]?.at ?? 0];
  const { index, handlers } = useReading(points.length, (place) =>
    byTime.center(points, start + ((place - MARGIN.left) / (right - MARGIN.left)) * (end - start)),
  );
  const point = points[index ?? last];
  if (!point) return null;

  const drawn = lines.map((line, i) => ({
    ...line,
    parts: partsOf(points, i, line.measured ?? false),
  }));
  const path = (part: readonly ValuePoint[]) =>
    part
      .map(
        ({ at, value }, i) =>
          `${i === 0 ? "M" : "L"}${x(at).toFixed(1)} ${y(Number(value)).toFixed(1)}`,
      )
      .join("");
  const names = apart(
    drawn.flatMap(({ label: name, parts }) => {
      const value = parts.at(-1)?.at(-1)?.value;
      return value === undefined ? [] : [{ name, y: y(Number(value)) }];
    }),
    bottom,
  );
  /** Those with nothing to tell at the start: their numbers are of less than the period. */
  const later = drawn.flatMap(({ label: name, parts }) => {
    const since = parts[0]?.[0]?.at ?? start;
    return since > start ? `, ${name} since ${date(since)}` : [];
  });
  const carried = runsOf(flat).filter((run) => run.partial);
  const zero = y(0);
  const at = x(point.at);
  const said = lines.map((line, i) => `${line.label} ${told(point.values[i])}`).join(", ");
  return (
    <>
      <ul className="grid grid-cols-2 gap-x-5 gap-y-1 sm:flex">
        {lines.map((line, i) => (
          <li key={line.label} className="flex items-center gap-2 text-ink-soft">
            <svg aria-hidden width="14" height="4" className={COLOUR[line.colour].stroke}>
              <line x1="0" x2="14" y1="2" y2="2" strokeWidth={widthOf(line)} />
            </svg>
            {line.label}
            <span className="num min-w-16 font-semibold text-ink">{told(point.values[i])}</span>
          </li>
        ))}
      </ul>
      <p className="num mt-1 mb-2 text-caption text-ink-faint">
        {index === null
          ? `Over the period, ${date(start)} – ${date(end)}${later.join("")}`
          : `Since the start, by ${dateTime(point.at)}`}
      </p>
      <svg
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index ?? last}
        aria-valuetext={`${dateTime(point.at)}: ${said}${point.partial ? ", partly carried over" : ""}`}
        width={width}
        height={HEIGHT}
        {...handlers}
        className="block max-w-full touch-pan-y rounded-control select-none"
      >
        <defs>
          <pattern
            id={`${id}hatch`}
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <line x1="0" y1="0" x2="0" y2="6" strokeWidth="2" className="stroke-ink-soft/30" />
          </pattern>
        </defs>
        {carried.map((run) => (
          <rect
            key={run.from}
            x={x(points[run.from]?.at ?? 0)}
            y={MARGIN.top}
            width={x(points[run.to]?.at ?? 0) - x(points[run.from]?.at ?? 0)}
            height={bottom - MARGIN.top}
            fill={`url(#${CSS.escape(`${id}hatch`)})`}
          />
        ))}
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
        {drawn.toReversed().map((line) => (
          <g key={line.label} className={COLOUR[line.colour].stroke}>
            {line.parts.map((part) =>
              runsOf(part).map((run) => (
                <path
                  key={part[run.from]?.at}
                  d={path(part.slice(run.from, run.to + 1))}
                  fill="none"
                  strokeWidth={widthOf(line)}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeDasharray={run.partial ? "2 5" : undefined}
                />
              )),
            )}
          </g>
        ))}
        {named &&
          names.map(({ name, y: place }) => (
            <text
              key={name}
              x={right + 8}
              y={place}
              dy="0.35em"
              className="fill-ink-soft text-caption"
            >
              {name}
            </text>
          ))}
        {index !== null && (
          <>
            <line
              x1={at}
              x2={at}
              y1={MARGIN.top - 4}
              y2={bottom}
              strokeWidth="1.5"
              className="stroke-ink-soft"
            />
            {lines
              .map((line, i) => ({ ...line, value: point.values[i] }))
              .toReversed()
              .map(
                ({ label: name, colour, value }) =>
                  value != null && (
                    <circle
                      key={name}
                      cx={at}
                      cy={y(Number(value))}
                      r="5"
                      strokeWidth="2"
                      className={`stroke-canvas ${COLOUR[colour].fill}`}
                    />
                  ),
              )}
          </>
        )}
      </svg>
    </>
  );
}
