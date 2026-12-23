import { CircleAlert, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx.ts";

const TONES = {
  /** The numbers are right, there is something to know. */
  info: { box: "bg-lume-wash", icon: "text-lume", Icon: Info },
  /** The numbers are incomplete, old or do not add up. */
  warn: { box: "bg-warn-wash", icon: "text-warn", Icon: TriangleAlert },
  /** Something failed and there is nothing to show instead. */
  error: { box: "bg-loss-wash", icon: "text-loss", Icon: CircleAlert },
};

interface NoticeProps {
  tone: keyof typeof TONES;
  /** What happened, in one line. */
  title: string;
  /** What it means for the numbers on the screen and what to do. */
  children?: ReactNode;
  /** A Button that fixes it. */
  action?: ReactNode;
}

/** A message that stays on the screen while it is true. */
export function Notice({ tone, title, children, action }: NoticeProps) {
  const { box, icon, Icon } = TONES[tone];
  return (
    <div
      role={tone === "error" ? "alert" : undefined}
      className={cx("flex flex-wrap items-start gap-x-4 gap-y-3 rounded-control p-3.5", box)}
    >
      <div className="flex min-w-60 grow basis-0 gap-2.5">
        <Icon aria-hidden className={cx("mt-0.5 size-4.5 shrink-0", icon)} />
        <div className="min-w-0 grow">
          <p className="font-medium">{title}</p>
          {children !== undefined && <div className="mt-0.5 text-ink-soft">{children}</div>}
        </div>
      </div>
      {action}
    </div>
  );
}
