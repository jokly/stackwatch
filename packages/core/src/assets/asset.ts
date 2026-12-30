/**
 * The dollars: what is held of them has no average price and no PnL. Those of Bybit all trade on
 * its spot but BYUSDT, which is USDT lent out in its Easy Earn, one for one. sUSDS is a share of
 * USDS in Sky. DAI and GHO are only on the chains.
 *
 * A name here is a promise: a token on a chain gets it by its contract (`token.ts`).
 */
export const STABLES = [
  "USDT",
  "USDC",
  "PYUSD",
  "RLUSD",
  "USAT",
  "USD1",
  "USDE",
  "USDG",
  "USDS",
  "USDTB",
  "XUSD",
  "BYUSDT",
  "sUSDS",
  "DAI",
  "GHO",
];

/** The coin whose price it has: BYUSDT is USDT, one for one. */
export const pricedAs = (asset: string): string => (asset === "BYUSDT" ? "USDT" : asset);

export const isStable = (asset: string): boolean => STABLES.includes(asset);
