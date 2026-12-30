import { decimal } from "@stackwatch/core/common/decimal";
import { type Services, services } from "../src/services.ts";
import { candlesOf, lineOf } from "./charts.ts";
import { exchangeAt } from "./exchange.ts";
import { COLD, DAY, moneyAt, REWARD, timeOf, WALLET } from "./portfolio.ts";
import { priceOf, TRADED } from "./prices.ts";
import { savingsPrice, walletsAt } from "./wallet.ts";

const HOUR = 3_600_000;
/** Fourteen months: "1Y" and "All" are not the same. */
const DAYS = 425;
/** The last week, and what comes after it, has a snapshot an hour, the days before it one each. */
const HOURLY = 8;
const EVENING = 23 * HOUR + 5 * 60_000;

/**
 * The app as it is at `now`, with a made-up exchange, wallets and prices. Whatever it asks the network
 * for is answered here: nothing gets out, whoever asks.
 */
export function demoAt(env: Env, now: number, start: number): Services {
  globalThis.fetch = async (input) => {
    const { host, pathname, searchParams } = new URL(input instanceof Request ? input.url : input);
    if (host === "eth.drpc.org") {
      const rate = decimal(savingsPrice(now, start)).shiftedBy(18).toFixed();
      return Response.json({ result: `0x${BigInt(rate).toString(16).padStart(64, "0")}` });
    }
    if (pathname === "/v5/market/kline") return Response.json(candlesOf(searchParams, now, start));
    if (pathname.startsWith("/chart/"))
      return Response.json(lineOf(pathname.slice("/chart/".length), searchParams, start));
    if (pathname !== "/v5/market/tickers")
      throw new Error(`a request to ${host}: the demo does not reach the network`);
    const list = TRADED.map((asset) => ({
      symbol: `${asset}USDT`,
      lastPrice: priceOf(asset, now, start),
    }));
    return Response.json({ retCode: 0, result: { list } });
  };
  return services(env, [exchangeAt(now, start)], walletsAt(now, start));
}

/**
 * Brings the database up to `now` as the app would have: by its own syncs, one after another. An empty
 * one gets fourteen months, with what a person wrote down in them; later it is what the cron would have
 * done since the last snapshot. Gives back the midnight of the first day, which all of the demo is
 * counted from.
 */
export async function live(env: Env, now: number): Promise<number> {
  const { first, last } = (await env.DB.prepare(
    "SELECT min(taken_at) AS first, max(taken_at) AS last FROM snapshots",
  ).first<{ first: number | null; last: number | null }>()) ?? { first: null, last: null };
  const start = first === null ? midnight(now) - DAYS * DAY : midnight(first);
  // Of the days before the demo was opened, all of them before a snapshot of those days: from then on
  // the person is the one who looks at it.
  const written = notes(start).filter(({ at }) => at > (last ?? 0) && at < start + DAYS * DAY);

  for (const at of syncs(start, now)) {
    if (at <= (last ?? 0)) continue;
    while (written[0] && written[0].at <= at) {
      const note = written.shift();
      if (note) await note.write(demoAt(env, note.at, start), note.at);
    }
    const { sync, history } = demoAt(env, at, start);
    await sync.run(at, { final: true });
    await history.run(0, at, { final: true });
  }
  const { snapshots } = demoAt(env, now, start);
  while ((await snapshots.count()).more);
  return start;
}

const midnight = (at: number) => Math.floor(at / DAY) * DAY;

function syncs(start: number, now: number): number[] {
  const hourly = start + (DAYS - HOURLY) * DAY + 5 * 60_000;
  const times: number[] = [];
  for (let at = start + EVENING; at < hourly; at += DAY) times.push(at);
  for (let at = hourly; at <= now; at += HOUR) times.push(at);
  return times;
}

type Note = { at: number; write: (app: Services, now: number) => Promise<unknown> };

/** What the person writes down by hand, the oldest first. */
function notes(start: number): Note[] {
  const { asset, bought, later, name: place } = COLD;
  const qty = decimal(bought.qty);
  const all: Note[] = [
    { at: start, write: ({ wallets }, at) => wallets.connect(WALLET.address, WALLET.name, at) },
    {
      at: timeOf(bought.day, start),
      write: async ({ balances, trades, capital }, at) => {
        await balances.add({ place, asset, qty }, at);
        await trades.add(
          {
            asset,
            side: "buy",
            qty,
            priceUsd: decimal(priceOf(asset, at, start)),
            fee: decimal("12"),
            feeIn: "usd",
            at,
          },
          at,
        );
        for (const name of Object.keys(moneyAt(0, at, start))) await capital.addAccount(name, at);
      },
    },
    {
      at: timeOf(later.day, start),
      write: async ({ balances }, at) => {
        const [held] = await balances.list();
        if (held) await balances.change(held, { place: undefined, qty: decimal(later.qty) }, at);
      },
    },
    {
      at: timeOf(REWARD.day, start),
      write: ({ trades }, at) =>
        trades.add({ asset: REWARD.asset, side: "reward", qty: decimal(REWARD.qty), at }, at),
    },
    ...Array.from({ length: 15 }, (_, month) => recordOf(month, start)),
  ];
  return all.toSorted((a, b) => a.at - b.at);
}

/** Of the capital, on the first of a month: written at the midnight after it, when its last snapshot is there. */
function recordOf(month: number, start: number): Note {
  const first = new Date(start + 3 * DAY);
  const from = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + month + 1, 1);
  return {
    at: from + DAY,
    write: async ({ capital }, at) => {
      const money = new Map(Object.entries(moneyAt(month, at, start)));
      const { accounts } = await capital.read();
      const amounts = accounts.map(({ id, name }) => ({
        accountId: id,
        usd: money.get(name) ?? null,
      }));
      const day = new Date(from).toISOString().slice(0, 10);
      await capital.addRecord({ day, from, to: from + DAY, amounts }, at);
    },
  };
}
