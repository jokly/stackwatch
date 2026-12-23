import { useRender } from "@base-ui/react/use-render";
import { ChevronLeft, type LucideIcon } from "lucide-react";
import type { ReactElement, ReactNode } from "react";

interface AppShellProps {
  /** NavItems, five now: they share the width of a phone. */
  nav: ReactNode;
  /** An IconButton or two of the whole app, next to the name at the top: the private mode. */
  tools?: ReactNode;
  children: ReactNode;
}

/** The frame of every screen: the navigation at the bottom of a phone, on the left of a desktop. */
export function AppShell({ nav, tools, children }: AppShellProps) {
  return (
    <div className="lg:grid lg:grid-cols-[12rem_1fr]">
      <header className="lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:gap-8 lg:px-4 lg:py-6">
        <div className="flex min-h-11 items-center justify-between gap-2 px-4 pt-2 sm:px-6 lg:-my-1.5 lg:-mr-2 lg:px-0 lg:pt-0 lg:pl-3">
          <Wordmark />
          {tools}
        </div>
        <nav
          aria-label="Screens"
          className="fixed inset-x-0 bottom-0 z-10 flex border-t border-line bg-panel pr-[max(0.25rem,env(safe-area-inset-right))] pb-[env(safe-area-inset-bottom)] pl-[max(0.25rem,env(safe-area-inset-left))] lg:static lg:flex-col lg:gap-1 lg:border-0 lg:bg-transparent lg:p-0"
        >
          {nav}
        </nav>
      </header>
      <main className="mx-auto w-full max-w-6xl min-w-0 px-4 pt-3 pb-28 sm:px-6 lg:px-8 lg:pt-6 lg:pb-16">
        {children}
      </main>
    </div>
  );
}

export function Wordmark() {
  return <span className="text-lead font-semibold font-stretch-expanded">stackwatch</span>;
}

interface NavItemProps {
  icon: LucideIcon;
  /** One short word: five of them stand in a row on a phone. */
  label: string;
  href: string;
  /** This screen is open. */
  current?: boolean;
  /** The router's link in place of a plain one: `<Link to="/assets" />`. */
  render?: ReactElement;
}

export function NavItem({ icon: Icon, label, href, current = false, render }: NavItemProps) {
  return useRender({
    defaultTagName: "a",
    render,
    props: {
      href,
      "aria-current": current ? "page" : undefined,
      className:
        "group flex min-h-14 min-w-0 grow basis-0 flex-col items-center justify-center gap-1 rounded-control text-caption font-medium text-ink-soft -outline-offset-2 hover:text-ink aria-[current]:text-ink lg:min-h-10 lg:grow-0 lg:basis-auto lg:flex-row lg:justify-start lg:gap-3 lg:px-3 lg:text-body lg:aria-[current]:bg-control",
      children: (
        <>
          <Icon aria-hidden className="size-5 group-aria-[current]:text-lume lg:size-4.5" />
          {/* Five words in a row: on the narrowest phones they need narrower letters. */}
          <span className="max-[359px]:font-stretch-85%">{label}</span>
        </>
      ),
    },
  });
}

interface PageHeaderProps {
  title: string;
  /**
   * Above the title, of a screen opened from another: its name and the router's link to it,
   * `<Link to="/assets" />`. An app on a phone's home screen has no "Back" of its own.
   */
  back?: { label: string; render: ReactElement };
  /** On the right: a SnapshotStatus, the main action. */
  children?: ReactNode;
}

/** The first thing on a screen. */
export function PageHeader({ title, back, children }: PageHeaderProps) {
  return (
    <>
      {back && <BackLink {...back} />}
      <div className="mb-6 flex min-h-11 flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="text-title font-semibold">{title}</h1>
        {children}
      </div>
    </>
  );
}

function BackLink({ label, render }: NonNullable<PageHeaderProps["back"]>) {
  return useRender({
    defaultTagName: "a",
    render,
    props: {
      className:
        "-ml-1 inline-flex h-8 items-center gap-1 rounded-control pr-2 text-ink-soft hover:text-ink pointer-coarse:h-11",
      children: (
        <>
          <ChevronLeft aria-hidden className="size-4" />
          {label}
        </>
      ),
    },
  });
}
