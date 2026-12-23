import { type Decimal, decimal, sum } from "@stackwatch/core/common/decimal";

// A made-up portfolio: nobody's amounts, days or addresses. Only what the person did is written down
// here, by the day counted from the first snapshot: 0.6 of a day is 14:24 UTC. What there is at any
// time, and what it has brought, follows from it.

export const DAY = 24 * 3_600_000;
export const timeOf = (day: number, start: number): number =>
  start + Math.round(day * 24 * 60) * 60_000;
/** What has happened by `now`. */
export const past = <T extends [day: number, ...rest: unknown[]]>(
  all: T[],
  now: number,
  start: number,
): T[] => all.filter(([day]) => timeOf(day, start) <= now);

/** Bought and sold on the exchange, at the price of the time. */
export const TRADES: [day: number, side: "buy" | "sell", asset: string, qty: string][] = [
  [-38.447, "buy", "BTC", "0.09"],
  [-38.384, "buy", "ETH", "2.8"],
  [-31.632, "buy", "SOL", "36"],
  [-24.569, "buy", "LINK", "110"],
  [-12.717, "buy", "ETH", "1.8"],
  [13.454, "buy", "BTC", "0.025"],
  [30.691, "buy", "SOL", "14"],
  [44.339, "buy", "DOGE", "6200"],
  [59.776, "buy", "LINK", "95"],
  [61.424, "buy", "ETH", "0.7"],
  [79.661, "sell", "DOGE", "6194"],
  [84.598, "sell", "SOL", "24"],
  [91.446, "sell", "ETH", "1.1"],
  [118.683, "buy", "LINK", "70"],
  [133.331, "buy", "BTC", "0.03"],
  [162.768, "buy", "ETH", "0.9"],
  [189.416, "buy", "SOL", "12"],
  [221.553, "buy", "BTC", "0.03"],
  [226.69, "sell", "LINK", "45"],
  [234.338, "buy", "ETH", "1.2"],
  [241.675, "buy", "SOL", "18"],
  [288.423, "buy", "ETH", "0.8"],
  [319.76, "buy", "BTC", "0.02"],
  [352.497, "buy", "ETH", "0.6"],
  [381.545, "sell", "BTC", "0.015"],
  [408.682, "buy", "SOL", "6"],
];

/** Coins that came to the exchange (above zero) or left it, to the wallet or the cold one. */
export const MOVES: [day: number, asset: string, qty: string][] = [
  [-40.6, "USDT", "40000"],
  ...Array.from({ length: 14 }, (_, month): [number, string, string] => [
    12.4 + month * 29.8,
    "USDT",
    month % 3 === 1 ? "2200" : "1500",
  ]),
  [95.5, "USDT", "-5000"],
  [205.5, "BTC", "-0.04"],
  [298.4, "USDT", "-3000"],
];

/** Put into Earn, or taken out of it. */
export const EARN: [day: number, usdt: number][] = [
  [-8.5, 4200],
  [93.4, 3500],
  [219.6, -2500],
  [326.5, 2800],
];
export const EARN_APR = 0.052;

/** A coin that came to the exchange for nothing: the person writes it down. */
export const REWARD = { day: 121.5, asset: "SOL", qty: "0.8" };
/** Written down by hand with its purchase, and later with what came there from the exchange. */
export const COLD = {
  name: "Cold wallet",
  asset: "BTC",
  bought: { day: 0.98, qty: "0.05" },
  later: { day: 205.5, qty: "0.09" },
};

/** The address spells DEMO, over and over. The rest is what the wallet had before the first day. */
export const WALLET = {
  address: `0x${"DE30".repeat(10)}`,
  name: "Main wallet",
  eth: "0.42",
  usdc: 15_500,
};
/** `all`: what there is by then, with what it has earned. */
export type Flow = [day: number, qty: number | "all"];
export const DEPOSITS: {
  protocol: string;
  chain: "ethereum" | "base";
  asset: "USDC" | "USDT";
  apy: number;
  flows: Flow[];
}[] = [
  {
    protocol: "Compound",
    chain: "base",
    asset: "USDC",
    apy: 0.039,
    flows: [
      [8.5, 6200],
      [154.4, "all"],
    ],
  },
  {
    protocol: "Aave",
    chain: "ethereum",
    asset: "USDT",
    apy: 0.044,
    flows: [
      [96.6, 4700],
      [249.5, -1400],
      [299.4, 3600],
    ],
  },
  {
    protocol: "Morpho",
    chain: "base",
    asset: "USDC",
    apy: 0.061,
    flows: [
      [156.6, 7300],
      [360.5, 1500],
    ],
  },
];
/** sUSDS: the quantity stays, the price grows from `priceUsd` of the first day. */
export const SAVINGS = { day: 21.6, usdc: 5400, priceUsd: 1.06, apy: 0.045 };

/** In the bank and in cash in the month of this number: what went to the exchange is not there. */
export function moneyAt(month: number, now: number, start: number): Record<string, Decimal> {
  const sent = past(MOVES, now, start).filter(([day, , qty]) => day > 0 && !qty.startsWith("-"));
  const saved = decimal(String(14_000 + month * 2_350));
  return {
    Bank: saved.minus(sum(sent.map(([, , qty]) => decimal(qty)))),
    Cash: decimal(String(1_200 + (month % 4) * 150)),
  };
}
