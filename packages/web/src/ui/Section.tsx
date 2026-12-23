import type { ReactNode } from "react";
import { useId } from "react";
import { cx } from "./cx.ts";

interface SectionProps {
  title: string;
  /** A Hint next to the title. */
  hint?: ReactNode;
  /** On the right: a filter, a button. */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}

/** A part of a screen. Parts are told apart by space and a heading, not by boxes. */
export function Section({ title, hint, actions, children, className }: SectionProps) {
  const id = useId();
  return (
    <section aria-labelledby={id} className={cx("min-w-0", className)}>
      <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex items-center gap-1">
          <h2 id={id} className="text-title font-semibold">
            {title}
          </h2>
          {hint}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

/** A surface of its own, for what is set apart from the page: a form, a block of settings. */
export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-overlay bg-panel p-4 sm:p-5", className)}>{children}</div>;
}

interface StatProps {
  label: string;
  hint?: ReactNode;
  /** A Money, a Change or a formatted number. */
  children: ReactNode;
  /** Under the number: what it is compared with, or since when. */
  note?: ReactNode;
}

/** One number with its name. */
export function Stat({ label, hint, children, note }: StatProps) {
  return (
    <div className="min-w-0">
      <div className="flex min-h-6 items-center gap-0.5 text-ink-soft">
        {label}
        {hint}
      </div>
      <div className="text-lead font-medium">{children}</div>
      {note !== undefined && <div className="text-caption text-ink-faint">{note}</div>}
    </div>
  );
}

interface EmptyProps {
  /** What is missing: `No trades yet`. */
  title: string;
  /** How it gets here. */
  children?: ReactNode;
  action?: ReactNode;
}

/** In place of a list or a chart that has nothing in it. */
export function Empty({ title, children, action }: EmptyProps) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-overlay border border-dashed border-line p-5 sm:p-6">
      <div className="max-w-prose">
        <p className="font-medium">{title}</p>
        {children !== undefined && <div className="mt-0.5 text-ink-soft">{children}</div>}
      </div>
      {action}
    </div>
  );
}

/** The place of something that is loading, in its size: `h-5 w-24`. */
export function Skeleton({ className }: { className: string }) {
  return (
    <span aria-hidden className={cx("block animate-pulse rounded-mark bg-control", className)} />
  );
}
