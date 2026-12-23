import { type Capital, CapitalAccountName, CapitalEntry } from "@stackwatch/contract/capital";
import type { CapitalChange } from "@stackwatch/core/capital/capital";
import { decimal } from "@stackwatch/core/common/decimal";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { Services } from "../services.ts";
import { body } from "./body.ts";

const RECORD = "/capital/records/:id{[0-9]+}";
const ACCOUNT = "/capital/accounts/:id{[0-9]+}";
const missing = (what: string) => new HTTPException(404, { message: `There is no such ${what}` });

const changeText = ({ changeUsd, coinsUsd, stablesUsd, savedUsd }: CapitalChange) => ({
  changeUsd: changeUsd.toFixed(),
  coinsUsd: coinsUsd?.toFixed() ?? null,
  stablesUsd: stablesUsd?.toFixed() ?? null,
  savedUsd: savedUsd?.toFixed() ?? null,
});
const entryOf = ({ amounts, ...day }: CapitalEntry) => ({
  ...day,
  amounts: amounts.map(({ accountId, usd }) => ({
    accountId,
    usd: usd === null ? null : decimal(usd),
  })),
});

export const capitalRoutes = ({ capital }: Pick<Services, "capital">) =>
  new Hono()
    .get("/capital", async (c) => {
      const { accounts, records, total } = await capital.read();
      return c.json({
        accounts: accounts.map(({ id, name }) => ({ id, name })),
        records: records
          .map(({ id, day, capitalUsd, snapshot, amounts, change }) => ({
            id,
            day,
            capitalUsd: capitalUsd.toFixed(),
            snapshot,
            amounts: amounts.map(({ account, usd }) => ({
              accountId: account.id,
              name: account.name,
              usd: usd?.toFixed() ?? null,
            })),
            change: change && { ...changeText(change), doubts: change.doubts },
          }))
          .toReversed(),
        total: total && {
          ...changeText(total),
          since: total.since,
          savedMonthlyUsd: total.savedMonthlyUsd?.toFixed() ?? null,
        },
      } satisfies Capital);
    })
    .post("/capital/records", body(CapitalEntry), async (c) => {
      await capital.addRecord(entryOf(c.req.valid("json")), Date.now());
      return c.body(null, 204);
    })
    .put(RECORD, body(CapitalEntry), async (c) => {
      const entry = entryOf(c.req.valid("json"));
      if (!(await capital.changeRecord(Number(c.req.param("id")), entry, Date.now())))
        throw missing("record");
      return c.body(null, 204);
    })
    .delete(RECORD, async (c) => {
      if (!(await capital.removeRecord(Number(c.req.param("id"))))) throw missing("record");
      return c.body(null, 204);
    })
    .post("/capital/accounts", body(CapitalAccountName), async (c) => {
      await capital.addAccount(c.req.valid("json").name, Date.now());
      return c.body(null, 204);
    })
    .put(ACCOUNT, body(CapitalAccountName), async (c) => {
      if (!(await capital.renameAccount(Number(c.req.param("id")), c.req.valid("json").name)))
        throw missing("account");
      return c.body(null, 204);
    })
    .delete(ACCOUNT, async (c) => {
      if (!(await capital.removeAccount(Number(c.req.param("id")), Date.now())))
        throw missing("account");
      return c.body(null, 204);
    });
