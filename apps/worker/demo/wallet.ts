import { type Chain, CHAINS } from "@stackwatch/core/assets/chain";
import { type Decimal, decimal } from "@stackwatch/core/common/decimal";
import type { HeldToken } from "@stackwatch/core/wallets/wallet";
import type { WalletTransaction } from "@stackwatch/core/wallets/walletTransfer";
import type { WalletSource } from "../src/use-cases/walletSource.ts";
import { DAY, DEPOSITS, type Flow, MOVES, past, SAVINGS, timeOf, WALLET } from "./portfolio.ts";
import { priceOf } from "./prices.ts";

const text = (value: number): Decimal => decimal(value.toFixed(6));
const grown = (apy: number, days: number) => (1 + apy) ** (days / 365);
/** Nobody's address or transaction: zeros, and a number at the end. */
const madeUp = (n: number, digits: number) => `0x${n.toString(16).padStart(digits, "0")}`;

/** What a share of sUSDS is worth: the demo has no other price of it on the market. */
export const savingsPrice = (now: number, start: number): string =>
  (SAVINGS.priceUsd * grown(SAVINGS.apy, (now - start) / DAY)).toFixed(8);

const isDemo = (address: string) => address.toLowerCase() === WALLET.address.toLowerCase();

/** Zerion as it would answer at `now`: only of the wallet of the demo, any other one has nothing. */
export function walletsAt(now: number, start: number): WalletSource {
  const { tokens, transactions } = walletAt(now, start);
  return {
    id: "zerion",
    name: "Zerion",
    missing: null,
    tokens: (address) => Promise.resolve(isDemo(address) ? tokens : []),
    transactions: (address, { from, to }) =>
      Promise.resolve(
        isDemo(address) ? transactions.filter(({ at }) => at >= from && at <= to) : [],
      ),
  };
}

function walletAt(now: number, start: number) {
  const today = (now - start) / DAY;
  const usdcUsd = priceOf("USDC", now, start);
  const idle = { USDC: WALLET.usdc, USDT: 0 };
  // What the exchange sent.
  for (const [, asset, qty] of past(MOVES, now, start))
    if (asset === "USDT" && qty.startsWith("-")) idle.USDT -= Number(qty);
  const tokens: HeldToken[] = [];
  const transactions: WalletTransaction[] = [];

  /** A dollar goes into a deposit (above zero) or comes back, and a share token the other way. */
  const move = (
    chain: Chain,
    day: number,
    asset: "USDC" | "USDT",
    qty: number,
    share: { contract: string; qty: Decimal },
  ) => {
    idle[asset] -= qty;
    const isIn = qty > 0;
    transactions.push({
      chain,
      // By its minute: the same whenever it is asked for.
      hash: madeUp(timeOf(day, 0) / 60_000, 64),
      at: timeOf(day, start),
      kind: isIn ? "deposit" : "withdraw",
      confirmed: true,
      moved: [
        {
          contract: contractOf(chain, asset),
          direction: isIn ? "out" : "in",
          qty: text(Math.abs(qty)),
        },
        { ...share, direction: isIn ? "in" : "out" },
      ],
    });
  };

  for (const [i, { protocol, chain, asset, apy, flows }] of DEPOSITS.entries()) {
    const receipt = madeUp(0xde30 + i, 40);
    const { qty, moved } = depositOn(today, apy, past(flows, now, start));
    for (const [day, change] of moved)
      move(chain, day, asset, change, { contract: receipt, qty: text(Math.abs(change)) });
    const priceUsd = asset === "USDC" ? usdcUsd : "1";
    if (qty > 0)
      tokens.push({
        ...tokenOf(chain, asset, text(qty), priceUsd),
        type: "deposit",
        protocol,
        receipt,
      });
  }
  if (timeOf(SAVINGS.day, start) <= now) {
    const paid = savingsPrice(timeOf(SAVINGS.day, start), start);
    const qty = text(SAVINGS.usdc / Number(paid));
    const contract = contractOf("ethereum", "sUSDS");
    move("ethereum", SAVINGS.day, "USDC", SAVINGS.usdc, { contract, qty });
    tokens.push(tokenOf("ethereum", "sUSDS", qty, savingsPrice(now, start)));
  }
  tokens.push(
    tokenOf("base", "ETH", decimal(WALLET.eth), priceOf("ETH", now, start)),
    tokenOf("base", "USDC", text(idle.USDC), usdcUsd),
    tokenOf("ethereum", "USDT", text(idle.USDT), "1"),
  );
  return { tokens, transactions };
}

/** What there is of a deposit on a day, and the quantity of each of its flows. */
function depositOn(today: number, apy: number, flows: Flow[]) {
  let [qty, since] = [0, 0];
  const moved: [day: number, change: number][] = [];
  for (const [day, flow] of flows) {
    qty *= grown(apy, day - since);
    const change = flow === "all" ? -qty : flow;
    moved.push([day, change]);
    [qty, since] = [qty + change, day];
  }
  return { qty: qty * grown(apy, today - since), moved };
}

function tokenOf(chain: Chain, symbol: string, qty: Decimal, priceUsd: string): HeldToken {
  return {
    chain,
    contract: symbol === CHAINS[chain].coin ? null : contractOf(chain, symbol),
    symbol,
    verified: true,
    type: "wallet",
    protocol: null,
    qty,
    priceUsd: decimal(priceUsd),
    valueUsd: qty.times(priceUsd),
    receipt: null,
  };
}

function contractOf(chain: Chain, name: string): string {
  const found = Object.entries(CHAINS[chain].contracts).find(([, asset]) => asset === name);
  if (!found) throw new Error(`There is no ${name} in the record of ${chain}`);
  return found[0];
}
