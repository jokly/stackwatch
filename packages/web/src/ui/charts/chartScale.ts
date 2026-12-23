import { ticks } from "d3-array";
import { timeTicks } from "d3-time";
import { axisChange, axisMoney, clock, day, month } from "../../format.ts";

/** One snapshot's total. */
export interface ValuePoint {
  at: number;
  /** In USD, as the API gives it. */
  value: string;
  /** A source did not answer: a part of the value was carried over. */
  partial?: boolean;
  /** What the readout tells besides the value, as `format.ts` writes it: `Realized +$12.00`. */
  detail?: string;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const DAY = 24 * 60 * 60_000;

/** A line from the point `from` to the point `to`, all of it measured or all of it partial. */
export interface Run {
  from: number;
  to: number;
  partial: boolean;
}

/** Splits the line where it changes its look. A step is partial when it ends in a partial point,
 * the first one also when it starts in one. */
export function runsOf(points: readonly ValuePoint[]): Run[] {
  const runs: Run[] = [];
  for (let i = 1; i < points.length; i++) {
    const partial = (points[i]?.partial ?? false) || (i === 1 && (points[0]?.partial ?? false));
    const last = runs.at(-1);
    if (last?.partial === partial) last.to = i;
    else runs.push({ from: i - 1, to: i, partial });
  }
  return runs;
}

export interface Tick {
  at: number;
  label: string;
}

/** The marks of a value axis: dollars, a share of 100%, or a change in percents. */
export type Marks = "money" | "share" | "change";

/**
 * Where values stand between the top and the bottom of the box, and the marks of the axis.
 * `zero`: the axis takes in zero, and a bar or an area that starts there stands on the box's edge.
 */
export function levelsOf(
  values: readonly number[],
  box: Pick<Box, "top" | "bottom">,
  { zero = false, marks: kind = "money" }: { zero?: boolean; marks?: Marks } = {},
) {
  const low = Math.min(...values, ...(zero ? [0] : []));
  const high = Math.max(...values, ...(zero ? [0] : []));
  // A line that never moves runs through the middle, not along the edge.
  const pad = (high - low) * 0.08 || Math.abs(high) * 0.01 || (kind === "change" ? 0.01 : 1);
  // Of all zeros, zero is in the middle: the box has an end that is not zero.
  const edge = zero && low !== high;
  const [bottom, top] = [edge && low === 0 ? 0 : low - pad, edge && high === 0 ? 0 : high + pad];
  const level = (value: number) =>
    box.bottom - ((value - bottom) / (top - bottom)) * (box.bottom - box.top);

  const marks = ticks(bottom, top, 4);
  const step = (marks[1] ?? 1) - (marks[0] ?? 0);
  const label =
    kind === "share"
      ? (mark: number) => `${Math.round(mark * 100)}%`
      : kind === "change"
        ? axisChange(Math.abs(step))
        : axisMoney(Math.abs(step), Math.max(Math.abs(low), Math.abs(high)));
  return {
    y: level,
    values: marks.map((mark): Tick => ({ at: level(mark), label: label(mark) })),
  };
}

/** Where the points stand in the box, and the marks of the axes. Needs two points or more. */
export function scaleOf(points: readonly ValuePoint[], box: Box, { zero = false } = {}) {
  const start = points[0]?.at ?? 0;
  const span = (points.at(-1)?.at ?? start) - start || 1;
  const levels = levelsOf(
    points.map((point) => Number(point.value)),
    box,
    { zero },
  );
  const x = (at: number) => box.left + ((at - start) / span) * (box.right - box.left);

  const label = span <= 2 * DAY ? clock : span <= 200 * DAY ? day : month;
  const count = Math.max(2, Math.floor((box.right - box.left) / 110));
  const times = timeTicks(new Date(start), new Date(start + span), count)
    .map((time) => ({ at: x(time.getTime()), label: label(time.getTime()) }))
    // A label is centred on its mark: at the edges half of it would be cut.
    .filter((tick) => tick.at > box.left + 24 && tick.at < box.right - 24)
    // Ticks closer than the label is exact: the day once, not at midnight and at noon.
    .filter((tick, i, all) => tick.label !== all[i - 1]?.label);

  return {
    x,
    y: (value: string) => levels.y(Number(value)),
    values: levels.values,
    times: times satisfies Tick[],
  };
}
