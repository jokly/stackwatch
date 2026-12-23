import type { Status } from "@stackwatch/contract/status";
import { Hono } from "hono";
import type { Services } from "../services.ts";

export const statusRoutes = ({ status }: Pick<Services, "status">) =>
  new Hono().get("/status", async (c) => {
    const sources = await status.sources(Date.now());
    return c.json({
      // Field by field: what the domain gets later does not leave by itself.
      sources: sources.map(({ source, name, lastOkAt, error, history, asksKey, key }) => ({
        source,
        name,
        lastOkAt,
        error,
        history,
        asksKey,
        key: key && {
          checkedAt: key.checkedAt,
          expiresAt: key.expiresAt,
          term: key.term,
          readOnly: key.readOnly,
        },
      })),
    } satisfies Status);
  });
