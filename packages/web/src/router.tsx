import { HistoryPeriod } from "@stackwatch/contract/portfolio";
import {
  createRootRoute,
  createRoute,
  createRouter,
  type ErrorComponentProps,
  lazyRouteComponent,
  Link,
  Outlet,
  type RouterHistory,
} from "@tanstack/react-router";
import {
  CircleDollarSign,
  Coins,
  Eye,
  EyeOff,
  Landmark,
  LayoutDashboard,
  SlidersHorizontal,
} from "lucide-react";
import { Fragment, useState } from "react";
import { z } from "zod";
import { hideAmounts } from "./format.ts";
import { AssetsScreen } from "./screens/assets/AssetsScreen.tsx";
import { CoinScreen } from "./screens/assets/CoinScreen.tsx";
import { CapitalScreen } from "./screens/capital/CapitalScreen.tsx";
import { OverviewScreen } from "./screens/overview/OverviewScreen.tsx";
import { SettingsScreen } from "./screens/settings/SettingsScreen.tsx";
import { StablesScreen } from "./screens/stables/StablesScreen.tsx";
import { TradesScreen } from "./screens/trades/TradesScreen.tsx";
import { AppShell, NavItem } from "./ui/AppShell.tsx";
import { IconButton } from "./ui/Button.tsx";
import { Notice } from "./ui/Notice.tsx";
import { Empty } from "./ui/Section.tsx";

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/assets", label: "Assets", icon: Coins },
  { to: "/stables", label: "Stables", icon: CircleDollarSign },
  { to: "/capital", label: "Capital", icon: Landmark },
  { to: "/settings", label: "Settings", icon: SlidersHorizontal },
] as const;

/** Of this device only: "1" while the amounts are hidden. */
const PRIVATE = "stackwatch.private";

/** Null also where the browser refuses its storage (Safari can). */
function stored(): string | null {
  try {
    return localStorage.getItem(PRIVATE);
  } catch {
    return null;
  }
}

/** The navigation stays while the screen in it changes or breaks. */
function Frame() {
  const [hidden, setHidden] = useState(() => {
    const was = stored() === "1";
    hideAmounts(was);
    return was;
  });
  function toggle() {
    hideAmounts(!hidden);
    // Where the browser refuses to keep it, the mode is not remembered.
    try {
      localStorage.setItem(PRIVATE, hidden ? "0" : "1");
    } catch {}
    setHidden(!hidden);
  }
  return (
    <AppShell
      tools={
        <IconButton
          icon={hidden ? EyeOff : Eye}
          label={hidden ? "Show amounts" : "Hide amounts"}
          onClick={toggle}
        />
      }
      nav={NAV.map(({ to, label, icon }) => (
        // The link itself says which screen is open (`aria-current`).
        <NavItem
          key={to}
          href={to}
          label={label}
          icon={icon}
          render={<Link to={to} activeOptions={{ exact: to === "/", includeSearch: false }} />}
        />
      ))}
    >
      {/* The numbers are text by the time they are drawn: the screen is drawn anew. */}
      <Fragment key={String(hidden)}>
        <Outlet />
      </Fragment>
    </AppShell>
  );
}

function Broken({ error }: ErrorComponentProps) {
  return (
    <Notice tone="error" title="This screen broke">
      {error instanceof Error ? error.message : "Reload the page"}
    </Notice>
  );
}

/** Without one each screen has its own: a week of the value, a month of the income, three of a price. */
const PeriodSearch = z.object({ period: HistoryPeriod.optional().catch(undefined) });

/** The line of "Overview": the value when there is none. */
const OverviewSearch = PeriodSearch.extend({
  chart: z.enum(["pnl", "performance"]).optional().catch(undefined),
});

/** A filter typed wrong is no filter. */
const TradesSearch = z.object({
  asset: z.string().min(1).optional().catch(undefined),
  side: z.enum(["buy", "sell", "reward"]).optional().catch(undefined),
  from: z.iso.date().optional().catch(undefined),
  to: z.iso.date().optional().catch(undefined),
});

const root = createRootRoute();
const app = createRoute({ getParentRoute: () => root, id: "app", component: Frame });
const inApp = { getParentRoute: () => app };

const screens = [
  createRoute({
    ...inApp,
    path: "/",
    validateSearch: OverviewSearch,
    component: OverviewScreen,
  }),
  createRoute({ ...inApp, path: "/assets", component: AssetsScreen }),
  createRoute({
    ...inApp,
    path: "/stables",
    validateSearch: PeriodSearch,
    component: StablesScreen,
  }),
  createRoute({
    ...inApp,
    path: "/assets/trades",
    validateSearch: TradesSearch,
    component: TradesScreen,
  }),
  // Under a word of its own: a coin may be called anything, also TRADES.
  createRoute({
    ...inApp,
    path: "/assets/coin/$asset",
    validateSearch: PeriodSearch,
    component: CoinScreen,
  }),
  createRoute({ ...inApp, path: "/capital", component: CapitalScreen }),
  createRoute({ ...inApp, path: "/settings", component: SettingsScreen }),
  // Any other address, within the frame.
  createRoute({
    ...inApp,
    path: "$",
    component: () => <Empty title="There is no such screen" />,
  }),
] as const;

/** A chunk of its own: the screens do not carry it. */
const design = createRoute({
  getParentRoute: () => root,
  path: "/design",
  component: lazyRouteComponent(() => import("./design/DesignPage.tsx"), "DesignPage"),
});

const routeTree = root.addChildren([app.addChildren(screens), design]);

/** `history` is for tests: the browser's address by default. */
export const createAppRouter = (history?: RouterHistory) =>
  createRouter({
    routeTree,
    defaultErrorComponent: Broken,
    scrollRestoration: true,
    ...(history && { history }),
  });

// Links, addresses and filters are typed by the routes above.
declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
