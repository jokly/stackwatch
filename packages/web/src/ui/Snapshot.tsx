import { RefreshCw } from "lucide-react";
import { ago, clock, dateTime } from "../format.ts";
import { IconButton } from "./Button.tsx";
import { cx } from "./cx.ts";
import { useNow } from "./useNow.ts";

const HOUR = 60 * 60_000;
/** Snapshots are hourly. With a quarter of an hour to spare, the next one has not come. */
const LATE = 1.25 * HOUR;

interface SnapshotStatusProps {
  /** Null before the first one. */
  takenAt: number | null;
  /** A source did not answer: its part was carried over. */
  partial?: boolean;
  /** A snapshot is being taken now. */
  refreshing?: boolean;
  onRefresh: () => void;
}

/** How fresh the numbers on the screen are, and the button that renews them. */
export function SnapshotStatus({
  takenAt,
  partial = false,
  refreshing = false,
  onRefresh,
}: SnapshotStatusProps) {
  const now = useNow();
  const late = takenAt !== null && now - takenAt > LATE;
  const warn = (partial || late) && !refreshing;
  const title = refreshing
    ? "Taking a snapshot"
    : takenAt === null
      ? "No snapshot yet"
      : partial
        ? "Partial snapshot"
        : late
          ? "Snapshot is late"
          : "Snapshot";
  return (
    <div className="flex items-center gap-2.5">
      <Dial
        part={takenAt === null ? 0 : Math.min(1, Math.max(0, now - takenAt) / HOUR)}
        warn={warn}
      />
      <div className="text-caption">
        {/* Only the state is announced: the age changes every minute. */}
        <div role="status" className={cx("font-medium", warn && "text-warn")}>
          {title}
        </div>
        {takenAt !== null && (
          <time
            dateTime={new Date(takenAt).toISOString()}
            title={dateTime(takenAt)}
            className="num text-ink-soft"
          >
            {now - takenAt < 24 * HOUR ? clock(takenAt) : dateTime(takenAt)}, {ago(takenAt, now)}
          </time>
        )}
      </div>
      <IconButton
        icon={RefreshCw}
        label="Take a snapshot now"
        busy={refreshing}
        onClick={onRefresh}
      />
    </div>
  );
}

const RADIUS = 11;
const LENGTH = 2 * Math.PI * RADIUS;

/** A clock face with one hand: it goes round in the hour between two snapshots. */
function Dial({ part, warn }: { part: number; warn: boolean }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 28 28"
      className={cx("size-7 shrink-0 -rotate-90", warn ? "text-warn" : "text-lume")}
      fill="none"
      strokeWidth="2.5"
    >
      <circle cx="14" cy="14" r={RADIUS} className="stroke-control" />
      <circle
        cx="14"
        cy="14"
        r={RADIUS}
        stroke="currentColor"
        strokeDasharray={`${part * LENGTH} ${LENGTH}`}
      />
      <line
        x1="14"
        y1="14"
        x2="21"
        y2="14"
        stroke="currentColor"
        strokeLinecap="round"
        transform={`rotate(${part * 360} 14 14)`}
      />
    </svg>
  );
}
