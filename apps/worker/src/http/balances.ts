import { ChangedBalance, type ManualBalances, NewBalance } from "@stackwatch/contract/balances";
import { decimal } from "@stackwatch/core/common/decimal";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Services } from "../services.ts";
import { body } from "./body.ts";

const PATH = "/balances/:accountId/:asset";
const missing = () => new HTTPException(404, { message: "There is no such balance" });

export const balanceRoutes = ({ balances }: Pick<Services, "balances">) =>
  new Hono()
    .get("/balances", async (c) => {
      const held = await balances.list();
      return c.json({
        balances: held.map(({ accountId, place, asset, qty, updatedAt }) => ({
          accountId,
          place,
          asset,
          qty: qty.toFixed(),
          updatedAt,
        })),
      } satisfies ManualBalances);
    })
    .post("/balances", body(NewBalance), async (c) => {
      const { qty, ...entry } = c.req.valid("json");
      await balances.add({ ...entry, qty: decimal(qty) }, Date.now());
      return c.body(null, 204);
    })
    .put(PATH, body(ChangedBalance), async (c) => {
      const { place, qty } = c.req.valid("json");
      const to = { place, qty: qty === undefined ? undefined : decimal(qty) };
      if (!(await balances.change(c.req.param(), to, Date.now()))) throw missing();
      return c.body(null, 204);
    })
    .delete(PATH, async (c) => {
      if (!(await balances.remove(c.req.param()))) throw missing();
      return c.body(null, 204);
    });
