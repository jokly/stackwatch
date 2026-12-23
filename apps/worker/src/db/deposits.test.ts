import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { expect, it } from "vitest";
import { loaded } from "../../test/rows.ts";
import { d1Deposits } from "./deposits.ts";

const HOUR = 3_600_000;
const HOURS = "WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 1000)";
const position = (type: string, protocol: string) =>
  `${HOURS} INSERT INTO snapshot_positions (snapshot_id, account_id, asset, position_type, qty, price_usd, value_usd, stale, protocol)
   SELECT i, 'bybit', 'USDC', '${type}', '5', '1', '5', 0, ${protocol} FROM n`;

it("finds the beginning of a deposit in a month of snapshots and reads few of them", async () => {
  // A snapshot an hour with the coin always in the wallet and in other protocols. In Aave it is
  // from 100 to 200 and from 650 on, in Morpho a part of one day.
  const others = ["Compound", "Euler", "Fluid", "Spark", "Yearn"];
  await loaded();
  await env.DB.batch([
    env.DB.prepare(
      `${HOURS} INSERT INTO snapshots (id, taken_at, total_usd, status) SELECT i, i * ${HOUR}, '5', 'ok' FROM n`,
    ),
    env.DB.prepare(position("wallet", "NULL")),
    ...others.map((protocol) => env.DB.prepare(position("deposit", `'${protocol}'`))),
    env.DB.prepare(`${position("deposit", "'Aave'")} WHERE i BETWEEN 100 AND 200 OR i >= 650`),
    env.DB.prepare(`${position("deposit", "'Morpho'")} WHERE i BETWEEN 505 AND 510`),
  ]);

  let last: { sql: string; params: unknown[] } = { sql: "", params: [] };
  const logger = { logQuery: (sql: string, params: unknown[]) => void (last = { sql, params }) };
  const deposits = d1Deposits(drizzle(env.DB, { logger }));
  const ask = (protocol: string, from: number, to: number) => ({
    deposit: { accountId: "bybit", protocol, asset: "USDC" },
    period: { from: from * HOUR, to: to * HOUR },
  });
  const found = await deposits.beginnings([
    ask("Aave", 250, 970),
    // It is there only before and after.
    ask("Aave", 300, 400),
    ask("Aave", 600, 650),
    // From the start of the period, not of the day.
    ask("Aave", 150, 300),
    ask("Morpho", 250, 970),
  ]);
  expect(found.map((one) => one && one.takenAt / HOUR)).toEqual([650, null, null, 150, null]);

  await deposits.beginnings([ask("Aave", 250, 970)]);
  const { meta } = await env.DB.prepare(last.sql)
    .bind(...last.params)
    .all();
  expect(meta.rows_read).toBeLessThan(400);
});
