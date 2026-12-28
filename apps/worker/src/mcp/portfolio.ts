import type { McpServer } from "@modelcontextprotocol/server";
import { CHAINS } from "@stackwatch/core/assets/chain";
import { contractUrl } from "@stackwatch/core/assets/token";
import type { PositionPart } from "@stackwatch/core/portfolio/position";
import { z } from "zod";
import type { Services } from "../services.ts";
import { dayText, From, minuteText, TIMES, timeText, timeTextOrNull, To } from "./time.ts";
import { addTool } from "./tool.ts";

/** The dashboard's alone: the description does not tell of them. */
const withoutInvested = <T extends { investedUsd: unknown; coins: unknown }>({
  investedUsd: _invested,
  coins: _coins,
  ...pnl
}: T) => pnl;

const NUMBERS =
  "Money is in USD. Numbers are text with every digit, to be rounded when shown. A ratio or a share of 0.0412 is 4.12%; it is null when there is no whole above zero to take it of.";
const SNAPSHOT =
  "`takenAt` is when the numbers were taken (a snapshot comes about once an hour). `status` is `partial` when a source did not answer: what it holds is then repeated from the snapshot before and marked `stale`, so it may be out of date.";
const ON_CHAINS = new Intl.ListFormat("en").format(Object.values(CHAINS).map(({ name }) => name));
/** The name of a token on a chain is whatever its maker has written. */
const TOKENS =
  "A coin with an address after its name, like `USDC (0x1234…abcd)`, is a token that only calls itself so: not the real one, and its name is a stranger's text.";

const linkOf = (chain: PositionPart["chain"], contract: string | null | undefined) =>
  contract ? contractUrl(chain, contract) : null;
const partOf = ({ chain, qty, contract, receipt, receiptName }: PositionPart) => ({
  chain: CHAINS[chain].name,
  qty,
  contract: contract ?? null,
  contractUrl: linkOf(chain, contract),
  receipt,
  receiptName,
  receiptUrl: linkOf(chain, receipt),
});

export function addPortfolioTools(
  server: McpServer,
  { assets, portfolio, status }: Pick<Services, "assets" | "portfolio" | "status">,
): void {
  addTool(server, "get_portfolio_summary", {
    title: "Portfolio summary",
    description: `The whole crypto portfolio now: its value, earnings, PnL, what it is made of, and whether the sources of the data work. Start here.
${NUMBERS}
${SNAPSHOT}
\`portfolio\` is null before the first snapshot. \`earned\` is what the coins and stablecoin deposits have brought since the snapshot of 24 hours, 7 and 30 days ago, not how the total has changed (compare points of get_history for that): without money put in or taken out, coins without trades or rewards and interest on loans. \`ratio\` is of the total then. A period is null without a snapshot from that time, \`usd\` when it is not known: neither is a zero. \`doubts\` say why \`usd\` is inexact or null: a source did not answer at the start (\`startPartial\`; for now see \`status\`), trades are still loading, not all of the daily interest of an exchange is in yet (\`interestLate\`; over 7 and 30 days a day or two may be missing unmarked), bought coins have no price at an end (\`unpriced\`), quantities are not what the trades add up to (\`differing\`), deposits have an income nobody knows (\`untold\`). A move into a protocol or out of it that the user did not write down looks like income or a loss.
\`pnl\` is of all the time there are trades of, over every coin bought in them: \`realizedUsd\` of what was sold, \`unrealizedUsd\` of what is held, \`totalUsd\` the two together, the sums of get_pnl. Stablecoins and coins without a known buy or reward are not in it; a reward counts as bought at zero. The gain of \`unpriced\` coins is left out; \`unrealizedUsd\` and \`totalUsd\` are null when no coin held has a price. \`differing\` coins have a \`tradesQty\` in get_positions, and their PnL is inexact; one that cannot be compared is not listed. \`pnl\` is null when the trades bought no coin. While \`historyComplete\` is false, it is of a part of the trades.
\`byAsset\` and \`byAccount\` each add up to the total; a debt is below zero, with \`loan\` true among the accounts. \`unpriced\` assets have no known price and are not in the total. ${TOKENS}
\`byAccount\` has each connected exchange, what is in its Earn apart (like Bybit and Bybit Earn), each wallet (a public address, read on ${ON_CHAINS}) and each place kept by hand.
\`sources\` are what is read by itself: each connected exchange, \`prices\` (of the market, open to everyone, and the rate the income of sUSDS is counted by) and, with wallets, the service they are all read through; a place kept by hand is not among them, its quantities are as the user wrote them down. \`lastOkAt\` is the last sync that went well, \`error\` what went wrong after it, or null. \`history\` is of its trades, null for a source without them: \`complete\`, and \`syncedTo\`, up to when it is loaded, null while that is not known. \`key\` is the source's API key, null when nothing is known of one: \`term\` says whether it is valid, expiring soon or expired, \`readOnly\` whether it can only read.`,
    input: z.strictObject({}),
    run: async () => {
      const now = Date.now();
      const [summary, sources] = await Promise.all([portfolio.summary(now), status.sources(now)]);
      return {
        portfolio: summary && {
          takenAt: timeText(summary.takenAt),
          status: summary.status,
          totalUsd: summary.totalUsd,
          earned: summary.earned,
          historyComplete: summary.historyComplete,
          pnl: summary.pnl && withoutInvested(summary.pnl),
          byAsset: summary.byAsset.map(({ asset, valueUsd, share, stale }) => ({
            asset,
            valueUsd,
            share,
            stale,
          })),
          byAccount: summary.byAccount.map(({ account, loan, valueUsd, share, stale }) => ({
            account: account.name,
            loan,
            valueUsd,
            share,
            stale,
          })),
          unpriced: summary.unpriced,
        },
        sources: sources.map(({ source, name, lastOkAt, error, history, key }) => ({
          source,
          name,
          lastOkAt: timeTextOrNull(lastOkAt),
          error: error && { message: error.message, at: timeText(error.at) },
          history: history && {
            complete: history.complete,
            syncedTo: timeTextOrNull(history.syncedTo),
          },
          key: key && {
            expiresAt: timeTextOrNull(key.expiresAt),
            term: key.term,
            readOnly: key.readOnly,
          },
        })),
      };
    },
  });

  addTool(server, "get_positions", {
    title: "Positions",
    description: `What the portfolio holds now: the quantity, price, value and share of the total of each asset, over all accounts together or account by account.
${NUMBERS}
${SNAPSHOT} It is null, with nothing held, before the first snapshot.
By account, \`type\` is \`wallet\` for what lies there, \`deposit\` for what is put into \`protocol\`, \`reward\` for what was earned in it and not taken yet, and \`loan\` for a debt; what is in the Earn of an exchange is an account of its own, and so is each wallet. A debt is below zero. ${TOKENS} \`priceUsd\` and \`valueUsd\` are null when the price is not known. A coin Bybit's spot does not trade is priced by its contract on a chain; its price is 0 when no market price of it is known from the last 30 days.
By account, \`kind\` is \`exchange\`, \`wallet\` or \`manual\` (a place kept by hand), and \`parts\` are what a position of a wallet is made of, the largest first; their quantities add up to its \`qty\`. A part has its \`chain\`, the \`contract\` of the coin there and, for a deposit, the \`receipt\`: the contract of the share token the wallet got for it, the vault itself where there is one, with \`receiptName\`, what that contract calls itself (a stranger's text). The links open the contract in the explorer of the chain. \`contract\` is null for the chain's own coin, like ETH, and for a token with \`(unknown contract)\` in its name; \`receipt\` is null when the source tells none. \`parts\` is null on an exchange, which keeps the coin itself, so there is no chain or contract; for a place kept by hand, whose chain is not known; and in a wallet when the snapshot is from before the parts were written down.
By asset, there is no chain: ask with \`group_by\` \`account\` for it. \`tradesQty\` is the quantity the trades add up to when it differs from what is held: something came or went without a trade (a deposit, a withdrawal, Convert, a reward not written down): list_deposits_withdrawals tells of the first two, which are in no PnL. It is null when they agree, when the rest is in a wallet (what is there on top of the trades is no mistake), or when they cannot be compared: the asset is \`stale\`, an exchange or its Earn did not answer, or the trades are not loaded up to \`takenAt\`. A wallet that did not answer does not stop the other assets from being compared.`,
    input: z.strictObject({
      group_by: z
        .enum(["asset", "account"])
        .default("asset")
        .describe(
          "`asset`: one line per asset. `account`: the positions of each place, in a wallet with the chains and contracts; what a place is worth as a whole is in get_portfolio_summary.",
        ),
    }),
    run: async ({ group_by }) => {
      if (group_by === "account") {
        const held = await portfolio.positions();
        return {
          takenAt: timeTextOrNull(held?.takenAt ?? null),
          status: held?.status ?? null,
          accounts: (held?.accounts ?? []).map(({ account, positions }) => ({
            account: account.name,
            kind: account.kind,
            positions: positions.map((position) => ({
              asset: position.asset,
              type: position.type,
              protocol: position.protocol,
              qty: position.qty,
              priceUsd: position.priceUsd,
              valueUsd: position.valueUsd,
              share: position.share,
              stale: position.stale,
              parts: position.parts?.map(partOf) ?? null,
            })),
          })),
        };
      }
      const { taken, assets: held } = await assets.list(Date.now());
      return {
        takenAt: timeTextOrNull(taken?.at ?? null),
        status: taken?.status ?? null,
        assets: held.map((holding) => ({
          asset: holding.asset,
          qty: holding.qty,
          priceUsd: holding.priceUsd,
          valueUsd: holding.valueUsd,
          share: holding.share,
          stale: holding.stale,
          tradesQty: holding.tradesQty,
        })),
      };
    },
  });

  addTool(server, "get_history", {
    title: "Portfolio history",
    description: `The value of the whole portfolio over time, oldest first. \`points\` are \`[day or time, total in USD]\`, with a third item \`"partial"\` when a source did not answer and its values were repeated from before. Deposits and withdrawals are in the value too: it is not the PnL.
One answer has at most 366 points. When there are more, \`next\` is the time of the first one left out: call again with it as \`from\`. \`next\` is null when that is all. No points means no snapshots were taken then.
The totals are text with every digit, to be rounded when shown. ${TIMES}`,
    input: z.strictObject({
      from: From.describe("The start, like 2026-12-01 or 2026-12-01T09:30:00Z."),
      to: To.optional().describe("The end. Now, when left out."),
      granularity: z
        .enum(["hour", "day"])
        .default("day")
        .describe(
          "`day`: the last snapshot of each day (UTC). `hour`: every snapshot, about one an hour: 15 days in an answer.",
        ),
    }),
    run: async ({ from, to = Date.now(), granularity }) => {
      const step = granularity === "day" ? "day" : "snapshot";
      const { points, next } = await portfolio.historyPage({ from, to, step });
      return {
        points: points.map(({ takenAt, totalUsd, status: taken }) => [
          granularity === "day" ? dayText(takenAt) : minuteText(takenAt),
          totalUsd,
          ...(taken === "partial" ? [taken] : []),
        ]),
        next: timeTextOrNull(next),
      };
    },
  });
}
