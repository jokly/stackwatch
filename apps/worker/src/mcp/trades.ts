import type { McpServer } from "@modelcontextprotocol/server";
import { Coin } from "@stackwatch/contract/input";
import { TradesQuery } from "@stackwatch/contract/trades";
import { z } from "zod";
import { placeOf, placeText } from "../http/trades.ts";
import type { Services } from "../services.ts";
import { From, TIMES, timeText, To } from "./time.ts";
import { addTool } from "./tool.ts";

export function addTradeTools(server: McpServer, { trades }: Pick<Services, "trades">): void {
  addTool(server, "list_trades", {
    title: "Trades",
    description: `The buys and sells of coins for dollars, newest first: those on the spot of the connected exchanges (\`source\` is the exchange, like \`bybit\`) and those the user wrote down by hand (\`source\` is \`manual\`). \`side\` \`reward\` is a coin that came for nothing (staking, Launchpool, an airdrop), written down by hand: its price, value and fee are 0, and the coin it was paid in means nothing. The interest an exchange pays in coins counts as rewards in get_pnl too, but is not listed here. A trade is a whole order: \`executions\` is how many parts it was filled in, \`priceUsd\` their average price, \`at\` the time of the last one. Convert is not here, nor deposits and withdrawals (list_deposits_withdrawals), nor what an exchange does not tell of any more (Bybit, what is older than two years at the first load).
\`qty\` and \`valueUsd\` are before the fee. \`feeUsd\` is the fee in USD, below zero when the exchange paid for the order; \`feeQty\` and \`feeAsset\` are the same fee as it was paid, null when the parts paid in different coins.
One answer has at most \`limit\` trades. When there are older ones, \`next\` is not null: call again with it as \`before\` and the rest of the parameters as they were. While \`historyComplete\` is false, the trade history is still loading: some trades are missing, an empty list too may be for that.
For the average price and the profit use get_pnl: it counts every execution at its own time, which this list does not show.
Money is in USD, USDT and USDC count as 1. Numbers are text with every digit, to be rounded when shown. ${TIMES} A period takes an order whole, by \`at\`.`,
    input: z.strictObject({
      asset: Coin.optional().describe("One coin, like BTC. All, when left out."),
      from: From.optional().describe("The start. From the oldest known trade, when left out."),
      to: To.optional().describe("The end. Up to the last trade, when left out."),
      limit: z.int().min(1).max(100).default(50),
      before: TradesQuery.shape.before.describe(
        "`next` of the answer before, to get older trades.",
      ),
    }),
    run: async ({ before, ...asked }) => {
      const [page, historyComplete] = await Promise.all([
        trades.page({ ...asked, before: before === undefined ? undefined : placeOf(before) }),
        trades.isComplete(Date.now()),
      ]);
      return {
        historyComplete,
        trades: page.trades.map((trade) => ({
          at: timeText(trade.at),
          source: trade.source,
          asset: trade.asset,
          side: trade.side,
          qty: trade.qty,
          priceUsd: trade.priceUsd,
          quoteAsset: trade.quoteAsset,
          valueUsd: trade.valueUsd,
          feeQty: trade.feeQty,
          feeAsset: trade.feeAsset,
          feeUsd: trade.feeUsd,
          executions: trade.executions,
        })),
        next: page.next && placeText(page.next),
      };
    },
  });
}
