import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";

/** What stands after `?`, by its shape. */
export function queryOf<T>(shape: z.ZodType<T>, c: Context): T {
  const query = shape.safeParse(c.req.query());
  if (query.success) return query.data;
  const where = query.error.issues[0]?.path.join(".");
  throw new HTTPException(400, { message: `Wrong in the address: ${where}` });
}
