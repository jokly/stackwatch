import {
  type Costs,
  NewTrade,
  type TradedAssets,
  type TradeFees,
  type Trades,
  TradesFilter,
  TradesQuery,
} from "@stackwatch/contract/trades";
import { decimal } from "@stackwatch/core/common/decimal";
import { type Context, Hono } from "hono";
import type { z } from "zod";
import { HTTPException } from "hono/http-exception";
import type { Services } from "../services.ts";
import type { TradePlace } from "../use-cases/trades.ts";
import { body } from "./body.ts";

/** A place in the list as the address, and the tool of MCP, has it: `<time>-<id>`. */
export const placeText = ({ at, id }: TradePlace) => `${at}-${id}`;
export function placeOf(text: string): TradePlace {
  const [at, id] = text.split("-");
  return { at: Number(at), id: Number(id) };
}

function queryOf<T>(shape: z.ZodType<T>, c: Context): T {
  const query = shape.safeParse(c.req.query());
  if (query.success) return query.data;
  const where = query.error.issues[0]?.path.join(".");
  throw new HTTPException(400, { message: `Wrong in the address: ${where}` });
}

export const tradeRoutes = ({ trades }: Pick<Services, "trades">) =>
  new Hono()
    .get("/trades", async (c) => {
      const { before, ...filter } = queryOf(TradesQuery, c);
      const page = await trades.page({
        ...filter,
        before: before === undefined ? undefined : placeOf(before),
      });
      return c.json({
        trades: page.trades.map((trade) => ({
          id: trade.id,
          source: trade.source,
          at: trade.at,
          asset: trade.asset,
          side: trade.side,
          qty: trade.qty.toFixed(),
          priceUsd: trade.priceUsd.toFixed(),
          quoteAsset: trade.quoteAsset,
          valueUsd: trade.valueUsd.toFixed(),
          feeQty: trade.feeQty?.toFixed() ?? null,
          feeAsset: trade.feeAsset,
          feeUsd: trade.feeUsd.toFixed(),
          executions: trade.executions,
        })),
        next: page.next && placeText(page.next),
      } satisfies Trades);
    })
    .post("/trades", body(NewTrade), async (c) => {
      const entry = c.req.valid("json");
      await trades.add(
        entry.side === "reward"
          ? { ...entry, qty: decimal(entry.qty) }
          : {
              ...entry,
              qty: decimal(entry.qty),
              priceUsd: decimal(entry.priceUsd),
              fee: decimal(entry.fee),
            },
        Date.now(),
      );
      return c.body(null, 204);
    })
    .delete("/trades/:id{[0-9]+}", async (c) => {
      if (!(await trades.remove(Number(c.req.param("id")))))
        throw new HTTPException(404, { message: "There is no such trade" });
      return c.body(null, 204);
    })
    .get("/trades/fees", async (c) => {
      const fees = await trades.fees(queryOf(TradesFilter, c));
      return c.json({ feesUsd: fees.toFixed() } satisfies TradeFees);
    })
    .get("/trades/assets", async (c) =>
      c.json({ assets: await trades.assets() } satisfies TradedAssets),
    )
    .get("/costs", async (c) => {
      const { historyComplete, assets } = await trades.costs(Date.now());
      return c.json({
        historyComplete,
        assets: assets.map((cost) => ({
          asset: cost.asset,
          qty: cost.qty.toFixed(),
          averagePriceUsd: cost.averagePriceUsd?.toFixed() ?? null,
          realizedPnlUsd: cost.realizedPnlUsd.toFixed(),
        })),
      } satisfies Costs);
    });
