import type { McpServer } from "@modelcontextprotocol/server";
import { Coin } from "@stackwatch/contract/input";
import { z } from "zod";
import type { Services } from "../services.ts";
import { From, TIMES, timeText, timeTextOrNull, To } from "./time.ts";
import { addTool } from "./tool.ts";

export function addAssetTools(
  server: McpServer,
  { assets, stables }: Pick<Services, "assets" | "stables">,
): void {
  addTool(server, "get_pnl", {
    title: "Profit and loss",
    description: `The profit and loss of each coin that was traded, and the income of the deposits in stablecoins.
\`coins\`: the average buy price, what is gained or lost on what is held (unrealized) and on what was sold (realized). Stablecoins and coins without trades or rewards are not in it.
The average is a moving one over all the buys, fees included, and the rewards at the price of zero: the interest an exchange pays in the coin and what the user wrote down as a reward (list_trades), so all a reward is worth is profit; null when no buy or reward is known. \`unrealizedPnl\` is for what is held now in all accounts, at the prices of \`takenAt\`, whatever the period; what came without a trade is counted at the same average, but what a wallet has on top of the trades is left out, though it is in \`qty\`; null when nothing is held, the coin is owed, or the price or the average is not known; of a coin that came only as rewards it is only of what they add up to, the rest having no known cost, and its \`ratio\` is null. \`realizedInPeriodUsd\` is of the sells from \`from\` to \`to\`, \`realizedAllTimeUsd\` of all the sells known: an exchange may tell of its last years only (Bybit, of two), the user may have added others by hand. What was sold above what the known trades bought has no known cost and is left out: 0 may mean that, not a sale without a gain.
While \`historyComplete\` is false, the trade history is still loading: every number here but \`qty\` and \`priceUsd\` is made of a part of the trades. \`tradesQty\` is what the trades add up to when it is not what is held (a deposit, a withdrawal, Convert, a reward not written down): the PnL is then less exact. Deposits and withdrawals are in no number here; list_deposits_withdrawals tells what came or went, and a coin that came from elsewhere needs its buy written down by hand. It is null when they agree or the rest is in a wallet, and also when they cannot be compared: the coin is \`stale\`, an exchange or its Earn did not answer, or the trades are not loaded up to \`takenAt\`. A wallet that did not answer does not stop the other coins from being compared. \`partial\` means that a source did not answer; what it holds is repeated from an earlier snapshot and marked \`stale\`.
\`stables\`: what each deposit in a stablecoin (the Earn of an exchange, a protocol) brought from \`from\` to \`to\`, what was put in or taken out not counted as income; null before the first snapshot. The income of sUSDS is counted by the rate of its contract, with USDS at $1, not by its market price, so it may differ from the change of its value. Stablecoins that lie idle are not in it, nor the interest on other coins. \`qty\` and \`valueUsd\` are of now: zero for a deposit that is closed. \`days\` is how many days of the period there is data of; null while the history of interest is loading, or when the price is not known. \`income\` is null when \`days\` is below 7: not a zero income, too little time to tell. Otherwise it is over those \`days\`, which may be less than the period. \`apy\` is the average day repeated for a year with compounding; null when it cannot be told. The \`income\` beside \`deposits\` is of all that have one, \`days\` the longest of them.
Money is in USD. Numbers are text with every digit, to be rounded when shown. A ratio of 0.0412 is 4.12%. ${TIMES}`,
    input: z.strictObject({
      asset: Coin.optional().describe("One coin, like BTC or USDT. All, when left out."),
      from: From.optional().describe("The start. 30 days before `to`, when left out."),
      to: To.optional().describe("The end. Now, when left out."),
    }),
    run: async (asked) => {
      const now = Date.now();
      const [{ period, taken, historyComplete, coins }, dollars] = await Promise.all([
        assets.pnl(asked, now),
        stables.pnl(asked, now),
      ]);
      return {
        from: timeText(period.from),
        to: timeText(period.to),
        takenAt: timeTextOrNull(taken?.at ?? null),
        status: taken?.status ?? null,
        historyComplete,
        coins: coins.map((coin) => ({
          asset: coin.asset,
          qty: coin.qty,
          priceUsd: coin.priceUsd,
          averagePriceUsd: coin.averagePriceUsd,
          unrealizedPnl: coin.unrealizedPnl,
          realizedInPeriodUsd: coin.realizedInPeriodUsd,
          realizedAllTimeUsd: coin.realizedPnlUsd,
          tradesQty: coin.tradesQty,
          stale: coin.stale,
        })),
        stables: dollars && {
          income: dollars.income,
          deposits: dollars.deposits.map((deposit) => ({
            protocol: deposit.protocol,
            account: deposit.account,
            asset: deposit.asset,
            qty: deposit.qty,
            valueUsd: deposit.valueUsd,
            stale: deposit.stale,
            days: deposit.days,
            income: deposit.income,
          })),
        },
      };
    },
  });
}
