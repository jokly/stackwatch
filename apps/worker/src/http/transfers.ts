import { Counted, NewTransfer, type Transfers } from "@stackwatch/contract/transfers";
import { decimal } from "@stackwatch/core/common/decimal";
import { paidIn } from "@stackwatch/core/deposits/deposit";
import { transactionUrl } from "@stackwatch/core/assets/token";
import { foundIn } from "@stackwatch/core/wallets/walletTransfer";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Services } from "../services.ts";
import { body } from "./body.ts";

export const transferRoutes = ({ transfers }: Pick<Services, "transfers">) =>
  new Hono()
    .get("/transfers", async (c) => {
      const shown = await transfers.list();
      return c.json({
        transfers: shown.transfers.map(
          ({ id, account, protocol, asset, direction, qty, at, found, counted }) => ({
            id,
            account,
            protocol,
            asset,
            direction,
            qty: qty.toFixed(),
            paidIn: found ? foundIn(asset) : paidIn(asset),
            at,
            url: found && transactionUrl(found.chain, found.hash),
            counted,
          }),
        ),
        unmatched: shown.unmatched.map(({ id, account, chain, hash, at }) => ({
          id,
          account,
          url: transactionUrl(chain, hash),
          at,
        })),
      } satisfies Transfers);
    })
    .post("/transfers", body(NewTransfer), async (c) => {
      const { deposit, qty, ...entry } = c.req.valid("json");
      await transfers.add({ ...deposit, ...entry, qty: decimal(qty) }, Date.now());
      return c.body(null, 204);
    })
    .put("/transfers/:id{[0-9]+}/counted", body(Counted), async (c) => {
      const { counted } = c.req.valid("json");
      if (!(await transfers.count(Number(c.req.param("id")), counted, Date.now())))
        throw new HTTPException(404, { message: "There is no such transfer" });
      return c.body(null, 204);
    })
    .delete("/transfers/unmatched/:id{[0-9]+}", async (c) => {
      if (!(await transfers.dismiss(Number(c.req.param("id")), Date.now())))
        throw new HTTPException(404, { message: "There is no such transaction" });
      return c.body(null, 204);
    })
    .delete("/transfers/:id{[0-9]+}", async (c) => {
      if (!(await transfers.remove(Number(c.req.param("id")))))
        throw new HTTPException(404, { message: "There is no such transfer" });
      return c.body(null, 204);
    });
