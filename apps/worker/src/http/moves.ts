import { type Moves, MovesQuery } from "@stackwatch/contract/moves";
import { directionOf } from "@stackwatch/core/moves/move";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Services } from "../services.ts";
import { placeOf, placeText } from "./trades.ts";

export const moveRoutes = ({ moves }: Pick<Services, "moves">) =>
  new Hono().get("/moves", async (c) => {
    const query = MovesQuery.safeParse(c.req.query());
    if (!query.success) {
      const where = query.error.issues[0]?.path.join(".");
      throw new HTTPException(400, { message: `Wrong in the address: ${where}` });
    }
    const { asset, before } = query.data;
    const [page, history] = await Promise.all([
      moves.page({ asset, before: before === undefined ? undefined : placeOf(before) }),
      moves.progress(Date.now()),
    ]);
    return c.json({
      moves: page.moves.map((move) => ({
        id: move.id,
        exchange: move.exchange,
        kind: move.kind,
        direction: directionOf(move.kind),
        state: move.state,
        at: move.at,
        asset: move.asset,
        qty: move.qty.toFixed(),
        feeQty: move.feeQty.toFixed(),
        chain: move.chain,
        address: move.address,
        wallet: move.wallet,
        txId: move.txId,
      })),
      next: page.next && placeText(page.next),
      history,
    } satisfies Moves);
  });
