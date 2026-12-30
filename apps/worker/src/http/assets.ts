import {
  type AssetDetail,
  type AssetPrices,
  type Assets,
  PricesQuery,
} from "@stackwatch/contract/assets";
import type { Holding } from "@stackwatch/core/portfolio/holding";
import { Hono } from "hono";
import type { Services } from "../services.ts";
import { partsText } from "./parts.ts";
import { queryOf } from "./query.ts";

const rowOf = (holding: Holding) => ({
  asset: holding.asset,
  qty: holding.qty.toFixed(),
  priceUsd: holding.priceUsd?.toFixed() ?? null,
  valueUsd: holding.valueUsd?.toFixed() ?? null,
  share: holding.share?.toFixed() ?? null,
  stale: holding.stale,
  averagePriceUsd: holding.averagePriceUsd?.toFixed() ?? null,
  unrealizedPnl: holding.unrealizedPnl && {
    usd: holding.unrealizedPnl.usd.toFixed(),
    ratio: holding.unrealizedPnl.ratio?.toFixed() ?? null,
  },
  tradesQty: holding.tradesQty?.toFixed() ?? null,
});

export const assetRoutes = ({ assets, priceHistory }: Pick<Services, "assets" | "priceHistory">) =>
  new Hono()
    .get("/assets", async (c) => {
      const { historyComplete, assets: held } = await assets.list(Date.now());
      return c.json({ historyComplete, assets: held.map(rowOf) } satisfies Assets);
    })
    .get("/assets/:asset", async (c) => {
      const coin = await assets.coin(c.req.param("asset"), Date.now());
      return c.json({
        historyComplete: coin.historyComplete,
        held: coin.holding && {
          ...rowOf(coin.holding),
          investedUsd: coin.holding.investedUsd?.toFixed() ?? null,
        },
        averagePriceUsd: coin.averagePriceUsd?.toFixed() ?? null,
        averageSellPriceUsd: coin.averageSellPriceUsd?.toFixed() ?? null,
        realizedPnlUsd: coin.realizedPnlUsd?.toFixed() ?? null,
        positions: coin.positions.map((position) => ({
          account: position.account,
          protocol: position.protocol,
          type: position.type,
          qty: position.qty.toFixed(),
          valueUsd: position.valueUsd?.toFixed() ?? null,
          stale: position.stale,
          parts: partsText(position.parts),
        })),
      } satisfies AssetDetail);
    })
    .get("/assets/:asset/prices", async (c) => {
      const { period } = queryOf(PricesQuery, c);
      const { points, goneAt } = await priceHistory.of(c.req.param("asset"), period, Date.now());
      return c.json({
        lastDay: goneAt === null ? null : new Date(goneAt).toISOString().slice(0, 10),
        points: points.map(({ at, priceUsd, candle, trades }) => ({
          at,
          priceUsd: priceUsd.toFixed(),
          candle: candle && {
            openUsd: candle.openUsd.toFixed(),
            highUsd: candle.highUsd.toFixed(),
            lowUsd: candle.lowUsd.toFixed(),
          },
          trades: trades.map((trade) => ({
            id: trade.id,
            side: trade.side,
            at: trade.at,
            qty: trade.qty.toFixed(),
            priceUsd: trade.priceUsd.toFixed(),
          })),
        })),
      } satisfies AssetPrices);
    });
