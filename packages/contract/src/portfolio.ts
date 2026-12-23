import { z } from "zod";

// Money and ratios are text with every digit. A ratio of 0.0412 is 4.12%.

/**
 * What the coins and the deposits in dollars have brought since the snapshot of that time, as in
 * `GET /api/capital`: not what was put in or taken out. Null: there is no snapshot from then.
 */
const Earned = z
  .object({
    /** Null when what the coins or the deposits brought is not known: `doubts` say why. */
    usd: z.string().nullable(),
    /** Of the total then. Null when that was nothing or less, and with `usd`. */
    ratio: z.string().nullable(),
    /** Why it may be wrong, besides a latest snapshot that is `partial`. */
    doubts: z.object({
      /** A source did not answer for the snapshot of that time. */
      startPartial: z.boolean(),
      /** Trades up to the latest snapshot are still to be loaded. */
      tradesLoading: z.boolean(),
      /**
       * An exchange pays interest once a day, and of some deposit none is in yet. A day or two missing
       * from 7 or 30 days is not marked.
       */
      interestLate: z.boolean(),
      /** Coins bought that have no price at the start or now. At one end only: `usd` is null. */
      unpriced: z.array(z.string()),
      /** Coins there is more or less of than the trades add up to. */
      differing: z.array(z.string()),
      /** Deposits it is without: `USDT in Flexible Savings`. */
      untold: z.array(z.string()),
    }),
  })
  .nullable();

/** The parts add up to the total. A debt is below zero. */
const part = {
  valueUsd: z.string(),
  /** Of the total. Null when more is owed than held. */
  share: z.string().nullable(),
  /** Some of it is carried over from an earlier snapshot. */
  stale: z.boolean(),
};

/** `GET /api/portfolio`: the latest snapshot as a whole. */
export const Portfolio = z.object({
  /** Null before the first one. */
  portfolio: z
    .object({
      totalUsd: z.string(),
      earned: z.object({ "24h": Earned, "7d": Earned, "30d": Earned }),
      /**
       * What `earned["24h"].usd` is made of, the largest move first: they add up to it, but for a
       * move of less than half a cent, which is not here. A coin is how much its PnL moved, a deposit
       * what it brought. Null with `usd`.
       */
      earned24hParts: z
        .array(
          z.object({
            asset: z.string(),
            /** Of a deposit: `Aave`. Null for a coin. */
            protocol: z.string().nullable(),
            usd: z.string(),
          }),
        )
        .nullable(),
      /** False while the trade history loads: the PnL is of a part of it. */
      historyComplete: z.boolean(),
      /** Of every coin the trades bought, since the first one. Null when there is none. */
      pnl: z
        .object({
          /** The other two together; null with the unrealized one. */
          totalUsd: z.string().nullable(),
          realizedUsd: z.string(),
          /** Null when coins are held and none of them has a price. Zero when nothing is held. */
          unrealizedUsd: z.string().nullable(),
          /** What the coins of the unrealized PnL cost: their average price × quantity. Null with it. */
          investedUsd: z.string().nullable(),
          /** Coins held that no source tells the price of: not in the unrealized PnL. */
          unpriced: z.array(z.string()),
          /** Coins with a `tradesQty` in `GET /api/assets`: their PnL is inexact. */
          differing: z.array(z.string()),
        })
        .nullable(),
      /**
       * Coins, dollars idle and in deposits, and debts, in this order; a kind without anything is not
       * here. A coin in a protocol is a coin. A debt is not taken off the rest, so `idle` is more than
       * the `idleUsd` of `GET /api/stables` when dollars are owed.
       */
      byKind: z.array(z.object({ kind: z.enum(["coins", "idle", "deposits", "debts"]), ...part })),
      /**
       * From A. What is owed of an asset is taken off what is held of it. Without the ones in
       * `otherAssets`: those under 1% of the total, when there is more than one.
       */
      byAsset: z.array(z.object({ asset: z.string(), ...part })),
      otherAssets: z.object({ count: z.number(), ...part }).nullable(),
      /** The oldest account first. What it owes is a part of its own. */
      byAccount: z.array(
        z.object({
          account: z.object({ id: z.string(), name: z.string() }),
          loan: z.boolean(),
          ...part,
        }),
      ),
      /** Assets no source tells the price of: not in the total. */
      unpriced: z.array(z.string()),
    })
    .nullable(),
});
export type Portfolio = z.infer<typeof Portfolio>;

export const HistoryPeriod = z.enum(["1W", "1M", "3M", "1Y", "All"]);
export type HistoryPeriod = z.infer<typeof HistoryPeriod>;

/** What `GET /api/portfolio/history` takes in its address. */
export const PortfolioHistoryQuery = z.object({ period: HistoryPeriod });

/**
 * `GET /api/portfolio/history`: the value up to the latest snapshot, oldest first. Past a month
 * of snapshots it is the last one of each day (UTC).
 */
export const PortfolioHistory = z.object({
  points: z.array(
    z.object({
      /** Unix milliseconds. */
      takenAt: z.number(),
      totalUsd: z.string(),
      /** `partial`: a source did not answer, its values are from an earlier snapshot. */
      status: z.enum(["ok", "partial"]),
    }),
  ),
});
export type PortfolioHistory = z.infer<typeof PortfolioHistory>;

/**
 * `GET /api/portfolio/sums?period=`: what the charts of "Overview" show besides the value, at the
 * same points as `GET /api/portfolio/history`. They are counted after each snapshot, a part each
 * hour; a trade or interest of the past makes them counted again from its time.
 */
export const PortfolioSums = z.object({
  points: z.array(
    z.object({
      takenAt: z.number(),
      status: z.enum(["ok", "partial"]),
      /** The total PnL of the coins then, as `pnl` of `GET /api/portfolio`. Null: not counted yet. */
      pnl: z
        .object({
          /** Null with the unrealized one, and all three while no coin was bought. */
          totalUsd: z.string().nullable(),
          realizedUsd: z.string().nullable(),
          unrealizedUsd: z.string().nullable(),
        })
        .nullable(),
      /**
       * The share of each kind of `byKind` in the total; zero is none of it, a debt is below zero,
       * null is more owed than held. Null: not counted yet.
       */
      kinds: z
        .object({
          coins: z.string().nullable(),
          idle: z.string().nullable(),
          deposits: z.string().nullable(),
          debts: z.string().nullable(),
        })
        .nullable(),
    }),
  ),
});
export type PortfolioSums = z.infer<typeof PortfolioSums>;

/**
 * `GET /api/portfolio/performance?period=`: how the portfolio and its coins grew by themselves,
 * against the price of BTC and ETH. A point is the last snapshot of a day (UTC), of a week past 90
 * days; the first is the one the period starts with, the last the latest whose PnL is counted.
 */
export const PortfolioPerformance = z.object({
  points: z.array(
    z.object({
      takenAt: z.number(),
      status: z.enum(["ok", "partial"]),
      /**
       * Ratios to the start: 0.05 is 5% up. Null: not known, or nothing of it was held yet; the next
       * known one goes on from the one before.
       */
      portfolio: z.string().nullable(),
      coins: z.string().nullable(),
      btc: z.string().nullable(),
      eth: z.string().nullable(),
      /** What starts anew here, as high as it was: its growth since the point before is not known. */
      breaks: z.array(z.enum(["portfolio", "coins"])),
    }),
  ),
  /** The PnL of the latest snapshots is still being counted. */
  counting: z.boolean(),
  /** Deposits the portfolio is without in some step: `USDT in Flexible Savings`. */
  untold: z.array(z.string()),
});
export type PortfolioPerformance = z.infer<typeof PortfolioPerformance>;

/** A bar of a chart: a day, a week from Monday or a month of UTC, by its first day. */
export const BarUnit = z.enum(["day", "week", "month"]);
export type BarUnit = z.infer<typeof BarUnit>;
export const barDay = z.iso.date();
