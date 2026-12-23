import type { ReactNode } from "react";
import { cx } from "./cx.ts";

const TONES = {
  /** A kind: buy, sell, loan, manual. Kinds differ by the word, not by a colour. */
  neutral: "bg-control text-ink-soft",
  warn: "bg-warn-wash text-warn",
  error: "bg-loss-wash text-loss",
  live: "bg-lume-wash text-lume",
};

interface BadgeProps {
  tone?: keyof typeof TONES;
  children: ReactNode;
}

export function Badge({ tone = "neutral", children }: BadgeProps) {
  return (
    <span
      className={cx(
        "inline-flex items-center rounded-[4px] px-1.5 py-px text-caption font-medium whitespace-nowrap",
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}
