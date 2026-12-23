import { type Decimal, sum } from "../common/decimal.ts";
import { type Trade, tradeValue } from "./trade.ts";

/** An execution as it is kept. `orderId` is the exchange's, its own in each; a manual trade has none. */
export type StoredTrade = Trade & {
  id: number;
  /** The ID of the exchange, or `MANUAL`. */
  source: string;
  orderId: string | null;
};

/** What a person did at once: an order with all its executions, or a manual trade. */
export type Order = Omit<StoredTrade, "orderId" | "feeQty" | "feeAsset"> & {
  valueUsd: Decimal;
  /** Both null when the executions paid in different coins: then only `feeUsd` is one number. */
  feeQty: Decimal | null;
  feeAsset: string | null;
  executions: number;
};

/**
 * In the order their executions first appear. `id` is the smallest of them, the time is the last
 * one's: the database puts the pages in order by the same two.
 */
export function ordersOf(trades: StoredTrade[]): Order[] {
  const orders = new Map<string | number, [StoredTrade, ...StoredTrade[]]>();
  for (const trade of trades) {
    const key = trade.orderId === null ? trade.id : `${trade.source} ${trade.orderId}`;
    const order = orders.get(key);
    if (order) order.push(trade);
    else orders.set(key, [trade]);
  }
  return [...orders.values()].map(orderOf);
}

function orderOf(executions: [StoredTrade, ...StoredTrade[]]): Order {
  const [first] = executions;
  const qty = sum(executions.map((execution) => execution.qty));
  const valueUsd = sum(executions.map(tradeValue));
  return {
    id: Math.min(...executions.map(({ id }) => id)),
    source: first.source,
    at: Math.max(...executions.map(({ at }) => at)),
    asset: first.asset,
    side: first.side,
    qty,
    priceUsd: executions.length === 1 ? first.priceUsd : valueUsd.div(qty),
    quoteAsset: first.quoteAsset,
    valueUsd,
    ...feeOf(executions),
    feeUsd: sum(executions.map(({ feeUsd }) => feeUsd)),
    executions: executions.length,
  };
}

function feeOf(executions: [StoredTrade, ...StoredTrade[]]): Pick<Order, "feeQty" | "feeAsset"> {
  // An execution without a fee says nothing of the coin.
  const paid = executions.filter(({ feeQty }) => !feeQty.isZero());
  const { feeAsset } = paid[0] ?? executions[0];
  if (paid.some((execution) => execution.feeAsset !== feeAsset))
    return { feeQty: null, feeAsset: null };
  return { feeQty: sum(paid.map(({ feeQty }) => feeQty)), feeAsset };
}
