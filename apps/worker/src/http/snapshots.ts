import type { Counted, LatestSnapshot } from "@stackwatch/contract/snapshots";
import { Hono } from "hono";
import type { Services } from "../services.ts";

export const snapshotRoutes = ({ snapshots }: Pick<Services, "snapshots">) =>
  new Hono()
    .get("/snapshots/latest", async (c) => {
      const latest = await snapshots.latest();
      return c.json({
        snapshot: latest && { takenAt: latest.takenAt, status: latest.status },
      } satisfies LatestSnapshot);
    })
    // After a sync, by the cron and "Refresh": a part each call, `more` asks for the next one.
    .post("/snapshots/count", async (c) => c.json((await snapshots.count()) satisfies Counted));
