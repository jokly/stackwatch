import { bisector } from "d3-array";
import { useId } from "react";
import { dateTime, money, moneyChange } from "../../format.ts";
import { runsOf, scaleOf, type Run, type ValuePoint } from "./chartScale.ts";
import { Carried } from "./Carried.tsx";
import { cx } from "../cx.ts";
import { Empty } from "../Section.tsx";
import { useReading, useWidth } from "./useChart.ts";

/** Above the plot is the place of the readout, on the right the values, below the dates. */
const MARGIN = { top: 48, right: 56, bottom: 28, left: 0 };
/** A readout with a `detail` has a line more. */
const DETAIL = 18;

const byTime = bisector((point: ValuePoint) => point.at);

interface ValueChartProps {
  /** `Portfolio value`. */
  label: string;
  /** By time, the oldest first. */
  points: readonly ValuePoint[];
  /**
   * A gain or a loss, as the PnL: the axis takes in zero, the line is `gain` above it and `loss`
   * below, the readout has a sign.
   */
  signed?: boolean;
}

/**
 * The value over time. A pointer, a finger or the arrow keys read it point by point; the numbers
 * stand above the line, where a finger does not cover them.
 */
export function ValueChart({ label, points, signed = false }: ValueChartProps) {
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
      <Plot label={label} points={points} signed={signed} width={width} />
      {points.some((point) => point.partial) && <Carried stroke="stroke-lume" />}
    </div>
  );
}

/** Of a signed line: what is above zero and what is below it. */
const SIDES = [
  { key: "above", line: "stroke-gain", area: "fill-gain/10" },
  { key: "below", line: "stroke-loss", area: "fill-loss/10" },
] as const;
const PLAIN = [{ key: "all", line: "stroke-lume", area: "fill-lume/10" }] as const;

function Plot({ label, points, signed, width }: Required<ValueChartProps> & { width: number }) {
  const id = useId();
  const extra = points.some(({ detail }) => detail) ? DETAIL : 0;
  const [top, height] = [MARGIN.top + extra, 280 + extra];
  const right = width - MARGIN.right;
  const bottom = height - MARGIN.bottom;
  const scale = scaleOf(points, { left: MARGIN.left, right, top, bottom }, { zero: signed });
  const last = points.length - 1;
  const [start, end] = [points[0]?.at ?? 0, points[last]?.at ?? 0];
  const { index, handlers } = useReading(points.length, (x) =>
    byTime.center(points, start + ((x - MARGIN.left) / (right - MARGIN.left)) * (end - start)),
  );
  const point = points[index ?? last];
  if (!point) return null;

  const path = (run: Run) =>
    points
      .slice(run.from, run.to + 1)
      .map(
        (p, i) =>
          `${i === 0 ? "M" : "L"}${scale.x(p.at).toFixed(1)} ${scale.y(p.value).toFixed(1)}`,
      )
      .join("");
  // A signed one fills up to zero, from both sides.
  const base = signed ? scale.y("0") : bottom;
  const area = (run: Run) =>
    `${path(run)}V${base.toFixed(1)}H${scale.x(points[run.from]?.at ?? 0).toFixed(1)}Z`;
  const sides = signed ? SIDES : PLAIN;
  const clip = (side: string) =>
    signed ? { clipPath: `url(#${CSS.escape(`${id}${side}`)})` } : {};

  const x = scale.x(point.at);
  const y = scale.y(point.value);
  const text = signed ? moneyChange(point.value) : money(point.value);
  const below = signed && Number(point.value) < 0;
  return (
    <div className="relative">
      <svg
        role="slider"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={index ?? last}
        aria-valuetext={`${dateTime(point.at)}: ${text}${point.detail ? `, ${point.detail}` : ""}${point.partial ? ", partly carried over" : ""}`}
        width={width}
        height={height}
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
            <line x1="0" y1="0" x2="0" y2="6" strokeWidth="2" className="stroke-lume/30" />
          </pattern>
          {signed && (
            <>
              <clipPath id={`${id}above`}>
                <rect x="0" y="0" width={width} height={base} />
              </clipPath>
              <clipPath id={`${id}below`}>
                <rect x="0" y={base} width={width} height={height - base} />
              </clipPath>
            </>
          )}
        </defs>
        {scale.values.map((tick) => (
          <g key={tick.at}>
            <line
              x1={MARGIN.left}
              x2={right}
              y1={tick.at}
              y2={tick.at}
              className={signed && tick.at === base ? "stroke-edge" : "stroke-line"}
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
        {scale.times.map((tick) => (
          <text
            key={tick.at}
            x={tick.at}
            y={height - 6}
            textAnchor="middle"
            className="num fill-ink-faint text-caption"
          >
            {tick.label}
          </text>
        ))}
        {sides.map((side) => (
          <g key={side.key} {...clip(side.key)}>
            {runsOf(points).map((run) => (
              <g key={run.from}>
                <path
                  d={area(run)}
                  className={run.partial ? undefined : side.area}
                  fill={run.partial ? `url(#${CSS.escape(`${id}hatch`)})` : undefined}
                />
                <path
                  d={path(run)}
                  fill="none"
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  strokeDasharray={run.partial ? "2 5" : undefined}
                  className={side.line}
                />
              </g>
            ))}
          </g>
        ))}
        {index !== null && (
          <line
            x1={x}
            x2={x}
            y1={top - 4}
            y2={bottom}
            strokeWidth="1.5"
            className="stroke-ink-soft"
          />
        )}
        <circle
          cx={x}
          cy={y}
          r="5"
          strokeWidth="2"
          className={cx(
            "stroke-canvas",
            signed ? (below ? "fill-loss" : "fill-gain") : "fill-lume",
          )}
        />
      </svg>
      {index !== null && (
        <div
          aria-hidden
          className="pointer-events-none absolute top-0 -translate-x-1/2 text-center whitespace-nowrap"
          style={{ left: `clamp(4.5rem, ${x}px, calc(100% - 4.5rem))` }}
        >
          <div className={cx("num font-semibold", signed && (below ? "text-loss" : "text-gain"))}>
            {text}
          </div>
          {point.detail && <div className="num text-caption text-ink-soft">{point.detail}</div>}
          <div className="num text-caption text-ink-soft">{dateTime(point.at)}</div>
        </div>
      )}
    </div>
  );
}
