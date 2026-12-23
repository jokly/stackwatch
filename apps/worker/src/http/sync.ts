import type { Synced } from "@stackwatch/contract/sync";
import { type Context, Hono } from "hono";
import type { Services } from "../services.ts";

/** Worth a new call at once. How the sync went otherwise is in /api/status. */
const callAgain = (c: Context) => c.json({ error: "A source refused the Worker's location" }, 503);
const isFinal = (c: Context) => c.req.query("final") === "true";

export const syncRoutes = ({ sync, history }: Pick<Services, "sync" | "history">) =>
  new Hono()
    .post("/sync", async (c) => {
      const taken = await sync.run(Date.now(), { final: isFinal(c) });
      if (taken.callAgain) return callAgain(c);
      return c.json({ exchanges: sync.exchanges } satisfies Synced);
    })
    .post("/sync/history", async (c) => {
      const place = Number(c.req.query("exchange") ?? "none");
      const loaded = await history.run(place, Date.now(), { final: isFinal(c) });
      if (!loaded) return c.json({ error: "There is no such exchange" }, 404);
      return loaded.callAgain ? callAgain(c) : c.body(null, 204);
    });
