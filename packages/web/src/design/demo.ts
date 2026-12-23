/**
 * A made-up portfolio. Nothing here comes from a source or a database. This file stands for the
 * API: it calculates and gives amounts and ratios as text, the screens only show them.
 */
import type { Part } from "../ui/charts/Allocation.tsx";
import type { ValuePoint } from "../ui/charts/chartScale.ts";
import { assignSeries, type Series } from "../ui/charts/series.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const OPENED_AT = Date.now();
/** The last snapshot: five minutes past the hour. */
export const TAKEN_AT = Math.floor((OPENED_AT - 5 * MINUTE) / HOUR) * HOUR + 5 * MINUTE;

const coinSeries = assignSeries(["BTC", "ETH", "SOL", "USDC", "USDS", "USDT"]);

export interface DemoAsset {
  symbol: string;
  name: string;
  quantity: string;
  price: string;
  value: string;
  /** Of the total. */
  share: string;
  /** Null: no trades, so no average price and no PnL. */
  average: string | null;
  pnl: string | null;
  pnlRatio: string | null;
  series: Series;
  manual?: boolean;
  /** The quantity in the trades is another one. */
  mismatch?: boolean;
  carried?: boolean;
}

const HOLDINGS = [
  { symbol: "BTC", name: "Bitcoin", quantity: 0.2184, price: 104_312.5, average: 88_690 },
  { symbol: "ETH", name: "Ethereum", quantity: 3.10074511, price: 3911.07, average: 4272.3 },
  { symbol: "SOL", name: "Solana", quantity: 24.5, price: 198.42, average: 142.1, mismatch: true },
  { symbol: "USDC", name: "USD Coin", quantity: 8200, price: 0.9998, average: null, carried: true },
  { symbol: "USDS", name: "Sky Dollar", quantity: 2504.18, price: 1.0001, average: null },
  { symbol: "USDT", name: "Tether", quantity: 350, price: 1, average: null, manual: true },
  { symbol: "PEPE", name: "Pepe", quantity: 21_400_000, price: 0.00001234, average: 0.00001233 },
  { symbol: "ARB", name: "Arbitrum", quantity: 1.204, price: 0.4105, average: 0.52 },
].map((coin) => ({
  ...coin,
  value: coin.quantity * coin.price,
  pnl: coin.average === null ? null : (coin.price - coin.average) * coin.quantity,
  pnlRatio: coin.average === null ? null : coin.price / coin.average - 1,
}));

/** Never `1.234e-7`: the API writes every digit. */
const text = (value: number) => value.toFixed(12);
const textOrNull = (value: number | null) => (value === null ? null : text(value));

const total = HOLDINGS.reduce((sum, coin) => sum + coin.value, 0);
export const TOTAL = text(total);
export const TOTAL_PNL = text(HOLDINGS.reduce((sum, coin) => sum + (coin.pnl ?? 0), 0));

export const ASSETS: DemoAsset[] = HOLDINGS.map((coin) => ({
  ...coin,
  quantity: text(coin.quantity),
  price: text(coin.price),
  value: text(coin.value),
  share: text(coin.value / total),
  average: textOrNull(coin.average),
  pnl: textOrNull(coin.pnl),
  pnlRatio: textOrNull(coin.pnlRatio),
  series: coinSeries(coin.symbol),
}));

export const BY_ASSET: Part[] = ASSETS.map(({ symbol, name, value, share, series }) => ({
  key: symbol,
  label: name,
  value,
  share,
  series,
}));

const placeSeries = assignSeries(["Bybit", "Aave", "Morpho", "Sky", "Manual"]);
const LOAN = -2000;
const PLACES: [string, number][] = [
  ["Aave", 6120.4],
  ["Morpho", 4079.6],
  ["Sky", 2504.43],
  ["Manual", 350],
];
const elsewhere = PLACES.reduce((sum, [, value]) => sum + value, LOAN);

/** With a loan: the rest adds up to more than the total. */
export const BY_PLACE: Part[] = [
  ...[["Bybit", total - elsewhere] as [string, number], ...PLACES].map(([label, value]) => ({
    key: label,
    label,
    value: text(value),
    share: text(value / total),
    series: placeSeries(label),
  })),
  {
    key: "loan",
    label: "Aave, loan",
    value: text(LOAN),
    share: text(LOAN / total),
    series: "other",
  },
];

export interface DemoPosition {
  protocol: string;
  token: string;
  value: string;
  /** Null: less than 7 days of snapshots. */
  apy: string | null;
  income: string | null;
  loan?: boolean;
}

export const POSITIONS: DemoPosition[] = [
  { protocol: "Aave", token: "USDC on Base", value: "6120.4", apy: "0.0412", income: "20.18" },
  { protocol: "Morpho", token: "USDC on Base", value: "4079.6", apy: "0.0587", income: "19.04" },
  { protocol: "Sky", token: "USDS on Ethereum", value: "2504.43", apy: null, income: null },
  {
    protocol: "Aave",
    token: "USDC on Base",
    value: text(LOAN),
    apy: "-0.0491",
    income: "-8.05",
    loan: true,
  },
];

export interface DemoTrade {
  id: string;
  at: number;
  kind: "Buy" | "Sell" | "Deposit" | "Withdrawal";
  symbol: string;
  quantity: string;
  price: string | null;
  total: string | null;
  manual?: boolean;
}

export const TRADES: DemoTrade[] = [
  {
    id: "1",
    at: TAKEN_AT - 7 * HOUR,
    kind: "Buy",
    symbol: "BTC",
    quantity: "0.0184",
    price: "103870",
    total: "1911.208",
  },
  {
    id: "2",
    at: TAKEN_AT - 2 * DAY,
    kind: "Sell",
    symbol: "ETH",
    quantity: "0.45",
    price: "3988.4",
    total: "1794.78",
  },
  {
    id: "3",
    at: TAKEN_AT - 5 * DAY,
    kind: "Deposit",
    symbol: "USDC",
    quantity: "1000",
    price: null,
    total: null,
    manual: true,
  },
  {
    id: "4",
    at: TAKEN_AT - 9 * DAY,
    kind: "Buy",
    symbol: "SOL",
    quantity: "6",
    price: "187.05",
    total: "1122.3",
  },
];

/** Hourly totals that wander and end at TOTAL; the same ones every time. */
function wander(hours: number): ValuePoint[] {
  let seed = 7;
  const random = () => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 2_147_483_647 - 0.5;
  };
  let value = total;
  const points: ValuePoint[] = [];
  for (let i = 0; i < hours; i++) {
    points.push({ at: TAKEN_AT - i * HOUR, value: text(value), partial: i > 52 && i < 84 });
    value *= 1 + random() * 0.011 - 0.00008;
  }
  return points.toReversed();
}
const HISTORY = wander(420 * 24);

export const PERIODS = [
  { value: "1W", label: "1W" },
  { value: "1M", label: "1M" },
  { value: "3M", label: "3M" },
  { value: "1Y", label: "1Y" },
  { value: "All", label: "All" },
] as const;
export type Period = (typeof PERIODS)[number]["value"];
const PERIOD_DAYS: Record<Period, number> = { "1W": 7, "1M": 30, "3M": 90, "1Y": 365, All: 420 };

/** Over a month, the last snapshot of each day, as the API will answer. */
export function historyOf(period: Period): ValuePoint[] {
  const days = PERIOD_DAYS[period];
  const points = HISTORY.slice(-days * 24);
  return days <= 30 ? points : points.filter((_, i) => (points.length - 1 - i) % 24 === 0);
}

/** The change of the total against the snapshot this many days ago. */
export function changeOver(days: number) {
  const before = Number(HISTORY.at(-1 - days * 24)?.value ?? total);
  return { value: text(total - before), ratio: text(total / before - 1) };
}
