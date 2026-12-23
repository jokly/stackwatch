import { Button as Base } from "@base-ui/react/button";
import { LoaderCircle, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx.ts";
import { Tooltip } from "./Tooltip.tsx";

const VARIANTS = {
  /** The one main action of a screen or a dialog. */
  primary: "bg-ink text-canvas hover:bg-ink-soft",
  secondary: "border border-edge text-ink hover:bg-control",
  /** In a row of a table or next to a heading. */
  ghost: "text-ink-soft hover:bg-control hover:text-ink",
  /** Takes something away. Only in the dialog that confirms it. */
  danger: "bg-loss text-canvas hover:bg-loss/85",
};

const BASE =
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap transition-colors select-none data-disabled:opacity-55 data-disabled:pointer-events-none";

/** A finger needs 44px, a mouse does not: the size follows the pointer, not the width. */
const SIZES = {
  md: "h-9 px-3.5 pointer-coarse:h-11",
  sm: "h-8 px-2.5 text-caption pointer-coarse:h-11",
};

interface Shared {
  variant?: keyof typeof VARIANTS;
  disabled?: boolean;
  /** The action is running: the button keeps its focus and its label and cannot be pressed. */
  busy?: boolean;
  onClick?: () => void;
  className?: string;
}

interface ButtonProps extends Shared {
  size?: keyof typeof SIZES;
  type?: "button" | "submit";
  icon?: LucideIcon;
  children: ReactNode;
}

export function Button({
  variant = "secondary",
  size = "md",
  type = "button",
  icon: Icon,
  busy = false,
  disabled = false,
  className,
  children,
  onClick,
}: ButtonProps) {
  return (
    <Base
      type={type}
      disabled={disabled || busy}
      focusableWhenDisabled={busy}
      aria-busy={busy || undefined}
      onClick={onClick}
      className={cx(BASE, SIZES[size], VARIANTS[variant], className)}
    >
      {busy ? (
        <LoaderCircle aria-hidden className="size-4 animate-spin" />
      ) : (
        Icon && <Icon aria-hidden className="size-4" />
      )}
      {children}
    </Base>
  );
}

interface IconButtonProps extends Shared {
  icon: LucideIcon;
  /** What it does: the accessible name and the tooltip. */
  label: string;
  /** A page elsewhere, opened in a new tab: then it is a link. */
  href?: string;
}

export function IconButton({
  variant = "ghost",
  icon: Icon,
  label,
  busy = false,
  disabled = false,
  className,
  onClick,
  href,
}: IconButtonProps) {
  const look = cx(BASE, "size-9 pointer-coarse:size-11", VARIANTS[variant], className);
  if (href)
    return (
      <Tooltip text={label}>
        <a href={href} target="_blank" rel="noreferrer" aria-label={label} className={look}>
          <Icon aria-hidden className="size-4" />
        </a>
      </Tooltip>
    );
  return (
    <Tooltip text={label}>
      <Base
        type="button"
        aria-label={label}
        disabled={disabled || busy}
        focusableWhenDisabled={busy}
        aria-busy={busy || undefined}
        onClick={onClick}
        className={look}
      >
        {busy ? (
          <LoaderCircle aria-hidden className="size-4 animate-spin" />
        ) : (
          <Icon aria-hidden className="size-4" />
        )}
      </Base>
    </Tooltip>
  );
}
