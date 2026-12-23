import { cx } from "../cx.ts";

/** Under a chart: what its dots mean. `stroke`: the class of the line's colour. */
export const Carried = ({ stroke }: { stroke: string }) => (
  <p className="mt-2 flex items-center gap-2 text-caption text-ink-soft">
    <svg aria-hidden width="24" height="4" className={cx("shrink-0", stroke)}>
      <line
        x1="1"
        y1="2"
        x2="23"
        y2="2"
        strokeWidth="2"
        strokeDasharray="2 5"
        strokeLinecap="round"
      />
    </svg>
    A source did not answer, its last values are carried over
  </p>
);
