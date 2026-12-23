import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

/**
 * The database `pnpm dev` uses, on this machine only: `cf d1 migrations apply` takes
 * an ID, not a name. The same ID is in package.json, `db:local`.
 */
const LOCAL_D1 = "00000000-0000-4000-8000-000000000001";

export default defineConfig(({ mode }) => ({
  worker: {
    name: "stackwatch",
    // Not newer than the workerd that `cf` and the Vite plugin bundle.
    compatibilityDate: "2026-12-08",
    entrypoint,
    assets: {
      // The Worker runs only for these paths; everything else is a static file.
      runWorkerFirst: ["/api/*", "/mcp"],
      // An unknown path is a screen of the app: it gets index.html.
      notFoundHandling: "single-page-application",
    },
    env: {
      DB: bindings.d1({
        name: "stackwatch",
        ...(mode === "development" ? { id: LOCAL_D1 } : {}),
      }),
      // Everybody's prices come from it. The site an account is on: api.bybit.id for Indonesia,
      // api.bybit.eu for the EU.
      BYBIT_API_BASE: bindings.text("https://api.bybit.com"),
      // What Claude Code sends to /mcp. Without it /mcp is closed.
      MCP_TOKEN: bindings.secret(),
      // Only of who has an account on the exchange, or wallets. A declared secret has to be there, or
      // the deploy stops, so these are declared for `pnpm dev` alone; a deploy takes them from the file
      // of `--secrets-file`.
      ...(mode === "development"
        ? {
            BYBIT_API_KEY: bindings.secret(),
            BYBIT_API_SECRET: bindings.secret(),
            ZERION_API_KEY: bindings.secret(),
          }
        : {}),
    },
    // Bybit refuses the USA, where a cron often runs: docs/agents/cloudflare.md.
    placement: { region: "aws:ap-southeast-1" },
    triggers: [triggers.scheduled({ schedule: "5 * * * *" })],
    previewUrls: false,
    // Why a sync failed and the CPU it took: `cf o11y telemetry query`. No keys, no answers of Bybit.
    observability: { enabled: true },
  },
}));
