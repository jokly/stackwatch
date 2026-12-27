import { type StableIncome, type Stables, StablesQuery } from "@stackwatch/contract/stables";
import type { Income } from "@stackwatch/core/deposits/yield";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Services } from "../services.ts";
import { partsText } from "./parts.ts";

const incomeText = ({ usd, apy }: Income) => ({
  usd: usd.toFixed(),
  apy: apy?.toFixed() ?? null,
});

export const stableRoutes = ({ stables }: Pick<Services, "stables">) =>
  new Hono()
    .get("/stables/income", async (c) => {
      const query = StablesQuery.safeParse(c.req.query());
      if (!query.success) throw new HTTPException(400, { message: "Wrong in the address: period" });
      const found = await stables.incomeBy(query.data.period, Date.now());
      return c.json({
        income: found && {
          unit: found.unit,
          bars: found.bars.map(({ day, usd, paidUsd, grownUsd }) => ({
            day,
            usd: usd?.toFixed() ?? null,
            paidUsd: paidUsd.toFixed(),
            grownUsd: grownUsd.toFixed(),
          })),
          untold: found.untold,
        },
      } satisfies StableIncome);
    })
    .get("/stables", async (c) => {
      const query = StablesQuery.safeParse(c.req.query());
      if (!query.success) throw new HTTPException(400, { message: "Wrong in the address: period" });
      const found = await stables.over(query.data.period, Date.now());
      return c.json({
        stables: found && {
          totalUsd: found.totalUsd.toFixed(),
          depositsUsd: found.depositsUsd.toFixed(),
          idleUsd: found.idleUsd.toFixed(),
          income:
            found.income && found.since !== null
              ? { ...incomeText(found.income), days: found.income.days, since: found.since }
              : null,
          deposits: found.deposits.map((deposit) => ({
            accountId: deposit.accountId,
            account: deposit.account,
            protocol: deposit.protocol,
            asset: deposit.asset,
            qty: deposit.qty.toFixed(),
            valueUsd: deposit.valueUsd?.toFixed() ?? null,
            stale: deposit.stale,
            parts: partsText(deposit.parts),
            days: deposit.days,
            income: deposit.income && incomeText(deposit.income),
            paidIn: deposit.paidIn,
            byHand: deposit.byHand,
          })),
        },
      } satisfies Stables);
    });
