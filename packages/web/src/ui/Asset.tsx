import { Check, Copy, TriangleAlert } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { shortAddress } from "../format.ts";
import { IconButton } from "./Button.tsx";
import { cx } from "./cx.ts";
import type { Series } from "./charts/series.ts";
import { SERIES_FILL, SERIES_INK } from "./charts/series.ts";

interface AssetProps {
  /** `BTC`, or the name of a protocol: `Aave`. */
  symbol: string;
  /** The second line: `Bitcoin`, `USDC on Base`. */
  name?: ReactNode;
  /** The colour it has in the allocation, so that the two can be matched. */
  series?: Series;
  /** A Badge: `Loan`, `Manual`. */
  badge?: ReactNode;
}

/** An asset or a protocol: a mark with its first letter, and its names. */
export function Asset({ symbol, name, series, badge }: AssetProps) {
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <span
        aria-hidden
        className={cx(
          "flex size-8 shrink-0 items-center justify-center rounded-full font-semibold",
          series === undefined
            ? "bg-control text-ink-soft"
            : [SERIES_FILL[series], SERIES_INK[series]].join(" "),
        )}
      >
        {symbol.slice(0, 1).toUpperCase()}
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="flex flex-wrap items-center gap-x-2 font-medium">
          {symbol}
          {badge}
        </span>
        {name !== undefined && <span className="text-caption text-ink-faint">{name}</span>}
      </span>
    </span>
  );
}

const COPY = {
  idle: { icon: Copy, label: "Copy address" },
  copied: { icon: Check, label: "Copied" },
  failed: { icon: TriangleAlert, label: "Could not copy" },
};

/** An EVM address: its ends are shown, the whole of it is copied. */
export function Address({ value }: { value: string }) {
  const [state, setState] = useState<keyof typeof COPY>("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2000);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      // Outside HTTPS there is no clipboard at all: that throws too.
      await navigator.clipboard.writeText(value);
      setState("copied");
    } catch {
      setState("failed");
    }
  }

  return (
    <span className="inline-flex items-center gap-0.5">
      <span title={value} className="num">
        {shortAddress(value)}
      </span>
      <IconButton {...COPY[state]} onClick={() => void copy()} />
      <span role="status" className="sr-only">
        {state !== "idle" && COPY[state].label}
      </span>
    </span>
  );
}
