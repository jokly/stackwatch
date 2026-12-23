import {
  type Portfolio,
  type PortfolioHistory,
  PortfolioHistoryQuery,
  type PortfolioPerformance,
  type PortfolioSums,
} from "@stackwatch/contract/portfolio";
import { foldSmall, type Part } from "@stackwatch/core/portfolio/allocation";
import type { Decimal } from "@stackwatch/core/common/decimal";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Services } from "../services.ts";
import type { EarnedOver } from "../use-cases/portfolio.ts";

const earnedText = (earned: EarnedOver | null) =>
  earned && {
    usd: earned.usd?.toFixed() ?? null,
    ratio: earned.ratio?.toFixed() ?? null,
    doubts: earned.doubts,
  };
const partText = ({ valueUsd, share, stale }: Part) => ({
  valueUsd: valueUsd.toFixed(),
  share: share?.toFixed() ?? null,
  stale,
});

/** Each as text, null as it is. */
const texts = <Name extends string>(values: Record<Name, Decimal | null>) =>
  Object.fromEntries(
    Object.entries<Decimal | null>(values).map(([name, value]) => [name, value?.toFixed() ?? null]),
  ) as Record<Name, string | null>;

export const portfolioRoutes = ({ portfolio }: Pick<Services, "portfolio">) =>
  new Hono()
    .get("/portfolio", async (c) => {
      const summary = await portfolio.summary(Date.now());
      const { large, other } = foldSmall(summary?.byAsset ?? []);
      return c.json({
        portfolio: summary && {
          totalUsd: summary.totalUsd.toFixed(),
          earned: {
            "24h": earnedText(summary.earned["24h"]),
            "7d": earnedText(summary.earned["7d"]),
            "30d": earnedText(summary.earned["30d"]),
          },
          earned24hParts:
            summary.earned24hParts?.map(({ asset, protocol, usd }) => ({
              asset,
              protocol,
              usd: usd.toFixed(),
            })) ?? null,
          historyComplete: summary.historyComplete,
          pnl: summary.pnl && {
            totalUsd: summary.pnl.totalUsd?.toFixed() ?? null,
            realizedUsd: summary.pnl.realizedUsd.toFixed(),
            unrealizedUsd: summary.pnl.unrealizedUsd?.toFixed() ?? null,
            investedUsd: summary.pnl.investedUsd?.toFixed() ?? null,
            unpriced: summary.pnl.unpriced,
            differing: summary.pnl.differing,
          },
          byKind: summary.byKind.map((part) => ({ kind: part.kind, ...partText(part) })),
          byAsset: large.map((part) => ({ asset: part.asset, ...partText(part) })),
          otherAssets: other && { count: other.count, ...partText(other) },
          byAccount: summary.byAccount.map((part) => ({
            account: { id: part.account.id, name: part.account.name },
            loan: part.loan,
            ...partText(part),
          })),
          unpriced: summary.unpriced,
        },
      } satisfies Portfolio);
    })
    .get("/portfolio/history", async (c) => {
      const query = PortfolioHistoryQuery.safeParse(c.req.query());
      if (!query.success) throw new HTTPException(400, { message: "Wrong in the address: period" });
      const points = await portfolio.history(query.data.period);
      return c.json({
        points: points.map(({ takenAt, totalUsd, status }) => ({
          takenAt,
          totalUsd: totalUsd.toFixed(),
          status,
        })),
      } satisfies PortfolioHistory);
    })
    .get("/portfolio/sums", async (c) => {
      const query = PortfolioHistoryQuery.safeParse(c.req.query());
      if (!query.success) throw new HTTPException(400, { message: "Wrong in the address: period" });
      const points = await portfolio.sums(query.data.period);
      return c.json({
        points: points.map(({ takenAt, status, pnl, kinds }) => ({
          takenAt,
          status,
          pnl: pnl && texts(pnl),
          kinds: kinds && texts(kinds),
        })),
      } satisfies PortfolioSums);
    })
    .get("/portfolio/performance", async (c) => {
      const query = PortfolioHistoryQuery.safeParse(c.req.query());
      if (!query.success) throw new HTTPException(400, { message: "Wrong in the address: period" });
      const { points, counting, untold } = await portfolio.performance(query.data.period);
      return c.json({
        points: points.map(({ takenAt, status, breaks, ...lines }) => ({
          takenAt,
          status,
          ...texts(lines),
          breaks,
        })),
        counting,
        untold,
      } satisfies PortfolioPerformance);
    });
