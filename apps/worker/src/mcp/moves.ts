import type { McpServer } from "@modelcontextprotocol/server";
import { Coin } from "@stackwatch/contract/input";
import { MovesQuery } from "@stackwatch/contract/moves";
import { directionOf } from "@stackwatch/core/moves/move";
import { z } from "zod";
import { placeOf, placeText } from "../http/trades.ts";
import type { Services } from "../services.ts";
import { From, TIMES, timeText, To } from "./time.ts";
import { addTool } from "./tool.ts";

export function addMoveTools(server: McpServer, { moves }: Pick<Services, "moves">): void {
  addTool(server, "list_deposits_withdrawals", {
    title: "Deposits and withdrawals",
    description: `The coins that came into the connected exchanges or left them without a trade, newest first, stablecoins too. \`exchange\` is the name of the exchange. \`kind\` is \`deposit\` (on a chain), \`internal\` (from another user of the exchange) or \`withdrawal\` (on a chain or to a user of the exchange, then \`chain\` is null). \`direction\` is \`in\` or \`out\`. \`state\` is \`done\`, \`pending\` (on its way) or \`failed\` (cancelled, rejected, rolled back). A deposit not credited yet has the start of the span it was found in as its \`at\`, until it is.
They are history only: they are in no average price, PnL or \`tradesQty\`. When a coin came from elsewhere, its buy is a manual trade in list_trades; a deposit of a coin without one explains a \`tradesQty\` of get_positions.
Not here, though they too change a balance without a trade: buys for fiat (by card, bank or P2P), Convert, rewards, airdrops and interest, transfers between the exchange's own accounts or sub-accounts. A \`tradesQty\` that no move here explains may come from one of them, not from a mistake.
\`qty\` and \`feeQty\` are as the exchange tells them: whether the fee is a part of \`qty\` is not known. \`address\` is the public address on the chain, when the exchange tells it; \`wallet\` the name of the user's connected wallet with that address.
One answer has at most \`limit\` moves. When there are older ones, \`next\` is not null: call again with it as \`before\` and the rest of the parameters as they were. While \`historyComplete\` is false, the history is still loading, from the oldest on: moves are missing.
Quantities are text with every digit. ${TIMES}`,
    input: z.strictObject({
      asset: Coin.optional().describe("One coin, like BTC. All, when left out."),
      from: From.optional().describe("The start. From the oldest known move, when left out."),
      to: To.optional().describe("The end. Up to the last move, when left out."),
      limit: z.int().min(1).max(100).default(50),
      before: MovesQuery.shape.before.describe("`next` of the answer before, to get older moves."),
    }),
    run: async ({ before, ...asked }) => {
      const [page, history] = await Promise.all([
        moves.page({ ...asked, before: before === undefined ? undefined : placeOf(before) }),
        moves.progress(Date.now()),
      ]);
      return {
        historyComplete: history.complete,
        moves: page.moves.map((move) => ({
          at: timeText(move.at),
          exchange: move.exchange,
          kind: move.kind,
          direction: directionOf(move.kind),
          state: move.state,
          asset: move.asset,
          qty: move.qty,
          feeQty: move.feeQty,
          chain: move.chain,
          address: move.address,
          wallet: move.wallet,
          txId: move.txId,
        })),
        next: page.next && placeText(page.next),
      };
    },
  });
}
