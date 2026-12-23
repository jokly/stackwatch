import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { PageHeader } from "../../ui/AppShell.tsx";
import { Tab, Tabs } from "../../ui/Tabs.tsx";

/** The top of both tabs of "Assets": the holdings and the trades. `children`: the tab's own action. */
export function AssetsHeader({ children }: { children: ReactNode }) {
  return (
    <>
      <PageHeader title="Assets">{children}</PageHeader>
      <Tabs label="Assets">
        <Tab
          label="Holdings"
          href="/assets"
          render={<Link to="/assets" activeOptions={{ exact: true, includeSearch: false }} />}
        />
        <Tab
          label="Trades"
          href="/assets/trades"
          render={<Link to="/assets/trades" activeOptions={{ includeSearch: false }} />}
        />
      </Tabs>
    </>
  );
}
