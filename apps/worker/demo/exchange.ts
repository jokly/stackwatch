import { type Decimal, decimal, ZERO } from "@stackwatch/core/common/decimal";
import type { ImportedPayout } from "@stackwatch/core/deposits/payout";
import type { Move } from "@stackwatch/core/moves/move";
import type { Fill } from "@stackwatch/core/trades/trade";
import type { Exchange, History } from "../src/use-cases/exchange.ts";
import { DAY, EARN, EARN_APR, MOVES, past, REWARD, timeOf, TRADES, WALLET } from "./portfolio.ts";
import { priceOf } from "./prices.ts";

const FLEXIBLE = "Flexible Savings";
const FEE = "0.001";
/** Half past midnight UTC, as Bybit does. */
const PAID_AT = 1 / 48;

/** Bybit as it would answer at `now`. */
export function exchangeAt(now: number, start: number): Exchange {
  const fills = past(TRADES, now, start).map(([day, side, asset, qty], i): Fill => {
    const at = timeOf(day, start);
    const priceUsd = decimal(priceOf(asset, at, start));
    const feeQty = decimal(qty).times(priceUsd).times(FEE);
    return {
      externalId: `demo-${i}`,
      orderId: `demo-order-${i}`,
      asset,
      side,
      qty: decimal(qty),
      priceUsd,
      quoteAsset: "USDT",
      feeQty,
      feeAsset: "USDT",
      at,
    };
  });
  const moves = past(MOVES, now, start).map(([day, asset, qty]): Move => {
    const isOut = qty.startsWith("-");
    return {
      kind: isOut ? "withdrawal" : "deposit",
      externalId: `demo-${day}`,
      asset,
      qty: decimal(qty).abs(),
      feeQty: ZERO,
      chain: asset === "BTC" ? "BTC" : "ETH",
      address: isOut && asset === "USDT" ? WALLET.address : null,
      txId: null,
      state: "done",
      at: timeOf(day, start),
    };
  });
  const earn = earnAt(now, start);

  const held = new Map<string, Decimal>();
  const add = (asset: string, qty: Decimal) => held.set(asset, (held.get(asset) ?? ZERO).plus(qty));
  for (const { asset, side, qty, priceUsd, feeQty } of fills) {
    const sign = side === "buy" ? 1 : -1;
    add(asset, qty.times(sign));
    add("USDT", qty.times(priceUsd).times(-sign).minus(feeQty));
  }
  for (const { kind, asset, qty } of moves) add(asset, kind === "deposit" ? qty : qty.negated());
  if (timeOf(REWARD.day, start) <= now) add(REWARD.asset, decimal(REWARD.qty));
  add("USDT", earn.put.negated());

  return {
    id: "bybit",
    name: "Bybit",
    balances: () =>
      Promise.resolve([...held].map(([asset, qty]) => ({ asset, qty, valueUsd: null }))),
    earn: () => Promise.resolve([{ protocol: FLEXIBLE, asset: "USDT", qty: earn.qty }]),
    key: () => Promise.resolve({ expiresAt: now + 60 * DAY, readOnly: true }),
    trades: toldBy(fills),
    moves: toldBy(moves),
    interest: [{ protocol: FLEXIBLE, earn: true, daily: true, history: toldBy(earn.payouts) }],
  };
}

/** Each day pays on what there is, with the interest before it. */
function earnAt(now: number, start: number) {
  const putBy = (at: number) => past(EARN, at, start).reduce((all, [, usdt]) => all + usdt, 0);
  const payouts: ImportedPayout[] = [];
  let earned = 0;
  const [first] = EARN[0] ?? [0];
  for (let day = Math.ceil(first); timeOf(day + PAID_AT, start) <= now; day++) {
    const at = timeOf(day + PAID_AT, start);
    const principal = putBy(at) + earned;
    const qty = ((principal * EARN_APR) / 365).toFixed(8);
    earned += Number(qty);
    payouts.push({
      externalId: `demo-${day}`,
      product: "demo",
      asset: "USDT",
      qty: decimal(qty),
      principal: decimal(principal.toFixed(8)),
      at,
    });
  }
  const put = putBy(now);
  return { put: decimal(String(put)), qty: decimal((put + earned).toFixed(8)), payouts };
}

/** A whole history in one step: up to now, from where the last one stopped. */
const toldBy =
  <Row extends { at: number }>(rows: Row[]): History<Row> =>
  (cursor, now) =>
    Promise.resolve({
      rows: rows.filter(({ at }) => at > Number(cursor ?? -Infinity)),
      cursor: String(now),
      syncedTo: now,
      more: false,
    });
