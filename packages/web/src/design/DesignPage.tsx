import {
  ChartColumn,
  CircleGauge,
  Hash,
  LayoutDashboard,
  Palette,
  SlidersHorizontal,
} from "lucide-react";
import { useLayoutEffect, useSyncExternalStore } from "react";
import { AppShell, NavItem } from "../ui/AppShell.tsx";
import { Basics } from "./Basics.tsx";
import { Charts } from "./Charts.tsx";
import { Controls } from "./Controls.tsx";
import { Numbers } from "./Numbers.tsx";
import { States } from "./States.tsx";
import { Together } from "./Together.tsx";

const PARTS = [
  { href: "#together", label: "Together", icon: LayoutDashboard, Part: Together },
  { href: "#basics", label: "Basics", icon: Palette, Part: Basics },
  { href: "#controls", label: "Controls", icon: SlidersHorizontal, Part: Controls },
  { href: "#numbers", label: "Numbers", icon: Hash, Part: Numbers },
  { href: "#charts", label: "Charts", icon: ChartColumn, Part: Charts },
  { href: "#states", label: "States", icon: CircleGauge, Part: States },
] as const;

function onHashChange(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

/** `/design`: every colour, size and component, in the frame the app itself has. */
export function DesignPage() {
  const hash = useSyncExternalStore(onHashChange, () => window.location.hash);
  const open = PARTS.find((part) => part.href === hash) ?? PARTS[0];
  useLayoutEffect(() => {
    // In braces: newer browsers answer a promise, and React takes what an effect returns
    // for its clean-up.
    window.scrollTo(0, 0);
  }, [open]);
  return (
    <AppShell
      nav={PARTS.map(({ href, label, icon }) => (
        <NavItem key={href} href={href} label={label} icon={icon} current={href === open.href} />
      ))}
    >
      <open.Part />
    </AppShell>
  );
}
