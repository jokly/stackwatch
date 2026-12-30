import type { Refused } from "@stackwatch/contract/input";
import { Refusal } from "@stackwatch/core/common/refusal";
import { SourceError } from "@stackwatch/core/sync/source";
import { Hono } from "hono";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import type { Services } from "../services.ts";
import { assetRoutes } from "./assets.ts";
import { balanceRoutes } from "./balances.ts";
import { capitalRoutes } from "./capital.ts";
import { moveRoutes } from "./moves.ts";
import { portfolioRoutes } from "./portfolio.ts";
import { snapshotRoutes } from "./snapshots.ts";
import { stableRoutes } from "./stables.ts";
import { statusRoutes } from "./status.ts";
import { syncRoutes } from "./sync.ts";
import { tradeRoutes } from "./trades.ts";
import { transferRoutes } from "./transfers.ts";
import { walletRoutes } from "./wallets.ts";

/** `/api/*`. Errors are `{ error }`. */
export function httpApp(services: Services): Hono {
  const app = new Hono();
  // Cloudflare Access lets a signed-in browser in, whatever page sends it: what changes something
  // is taken only from our own. JSON and DELETE from another site are stopped by the browser.
  app.use(csrf());
  app.route("/api", assetRoutes(services));
  app.route("/api", balanceRoutes(services));
  app.route("/api", capitalRoutes(services));
  app.route("/api", moveRoutes(services));
  app.route("/api", portfolioRoutes(services));
  app.route("/api", snapshotRoutes(services));
  app.route("/api", stableRoutes(services));
  app.route("/api", statusRoutes(services));
  app.route("/api", syncRoutes(services));
  app.route("/api", tradeRoutes(services));
  app.route("/api", transferRoutes(services));
  app.route("/api", walletRoutes(services));

  app.notFound((c) => c.json({ error: "Not found" }, 404));
  app.onError((error, c) => {
    if (error instanceof HTTPException && error.status < 500)
      return c.json({ error: error.message || "Bad request" }, error.status);
    if (error instanceof Refusal)
      return c.json({ error: error.message, fields: error.faults } satisfies Refused, 422);
    // Its message is for the user. Only the prices of a chart are asked for while a person waits.
    if (error instanceof SourceError) {
      console.error(error.message);
      return c.json({ error: error.message }, 502);
    }
    console.error(error);
    return c.json({ error: "Something broke on the server" }, 500);
  });
  return app;
}
