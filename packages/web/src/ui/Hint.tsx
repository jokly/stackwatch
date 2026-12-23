import { Popover } from "@base-ui/react/popover";
import { CircleQuestionMark, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx.ts";

interface HintProps {
  /** What is explained: `average price`. */
  about: string;
  /** It says why a number may be wrong: a triangle in place of the question mark. */
  warn?: boolean;
  children: ReactNode;
}

/** Says how a number is counted. Opens by hover, tap and keyboard. */
export function Hint({ about, warn = false, children }: HintProps) {
  const Icon = warn ? TriangleAlert : CircleQuestionMark;
  return (
    <Popover.Root>
      <Popover.Trigger
        openOnHover
        aria-label={`About ${about}`}
        className={cx(
          "relative inline-flex size-6 shrink-0 items-center justify-center rounded-full before:absolute before:-inset-2.5 pointer-fine:before:hidden",
          warn ? "text-warn" : "text-ink-faint hover:text-ink data-popup-open:text-ink",
        )}
      >
        <Icon aria-hidden className="size-4" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} collisionPadding={16} className="z-30">
          <Popover.Popup className="max-w-72 rounded-control bg-control p-3 text-caption text-ink shadow-float transition-opacity duration-100 data-ending-style:opacity-0 data-starting-style:opacity-0">
            <Popover.Description render={<div />}>{children}</Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
