import { zValidator } from "@hono/zod-validator";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";

/** The JSON of a request in this shape, for `c.req.valid("json")`. The dashboard checks it too. */
export const body = <T extends z.ZodType>(shape: T) =>
  zValidator("json", shape, (result) => {
    if (result.success) return;
    const where = result.error.issues[0]?.path.join(".");
    throw new HTTPException(400, { message: `Wrong in the request: ${where || "its body"}` });
  });
