import { NewWallet, type Wallets } from "@stackwatch/contract/wallets";
import { CHAINS } from "@stackwatch/core/assets/chain";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Services } from "../services.ts";
import { body } from "./body.ts";

export const walletRoutes = ({ wallets }: Pick<Services, "wallets">) =>
  new Hono()
    .get("/wallets", async (c) => {
      const { source, missing, wallets: connected } = await wallets.list();
      return c.json({
        source,
        chains: Object.values(CHAINS).map(({ name }) => name),
        missing,
        wallets: connected.map(({ accountId, address, name }) => ({ accountId, address, name })),
      } satisfies Wallets);
    })
    .post("/wallets", body(NewWallet), async (c) => {
      const { address, name } = c.req.valid("json");
      await wallets.connect(address, name, Date.now());
      return c.body(null, 204);
    })
    .delete("/wallets/:accountId", async (c) => {
      if (!(await wallets.disconnect(c.req.param("accountId"), Date.now())))
        throw new HTTPException(404, { message: "There is no such wallet" });
      return c.body(null, 204);
    });
