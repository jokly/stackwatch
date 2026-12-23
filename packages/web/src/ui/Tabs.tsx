import { useRender } from "@base-ui/react/use-render";
import type { ReactElement, ReactNode } from "react";
import { cx } from "./cx.ts";
import { OPTION } from "./Segmented.tsx";

interface TabsProps {
  /** What the tabs are parts of: `Assets`. */
  label: string;
  /** Tabs. */
  children: ReactNode;
}

/** The parts of one screen, each at its own address. A choice that stays on the address: a Segmented. */
export function Tabs({ label, children }: TabsProps) {
  return (
    <nav aria-label={label} className="mb-6 flex flex-wrap gap-1">
      {children}
    </nav>
  );
}

interface TabProps {
  label: string;
  href: string;
  /** This part is open. */
  current?: boolean;
  /** The router's link in place of a plain one: `<Link to="/assets/trades" />`. */
  render?: ReactElement;
}

export function Tab({ label, href, current = false, render }: TabProps) {
  return useRender({
    defaultTagName: "a",
    render,
    props: {
      href,
      "aria-current": current ? "page" : undefined,
      className: cx(
        OPTION,
        "aria-[current]:border-edge aria-[current]:bg-control aria-[current]:text-ink",
      ),
      children: label,
    },
  });
}
