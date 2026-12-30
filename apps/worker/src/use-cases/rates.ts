import { type Decimal, isClose, ZERO } from "@stackwatch/core/common/decimal";
import { type RateContract, ratedIn } from "@stackwatch/core/deposits/deposit";
import type { Position } from "@stackwatch/core/portfolio/position";
import { pricesOf, type Snapshot } from "@stackwatch/core/portfolio/snapshot";
import { SourceError } from "@stackwatch/core/sync/source";
import { attemptOf } from "./attempt.ts";

/** `sources/ethereum/ethereum.ts`: how much of its coin one share is worth. Throws a `SourceError`. */
export type RateSource = { rate(of: RateContract): Promise<Decimal> };

export const rateUseCases = (source: RateSource) => ({
  /**
   * The positions with the rates of the shares among them, one request for each token, none without
   * them. A rate that does not come, or is far from the market price, is the one of the snapshot
   * before. `error`: what went wrong, for the status.
   */
  rated: async (
    snapshot: Snapshot,
    before: Snapshot | null,
  ): Promise<{ positions: Position[]; error: SourceError | null }> => {
    let error: SourceError | null = null;
    const rates = new Map<string, Decimal | null>();
    for (const [asset, contract] of ratedIn(snapshot.positions)) {
      const told = await attemptOf("rates", async () => {
        const rate = await source.rate(contract);
        // Not with the rate before: were that one wrong, every right one after it would be refused.
        const price = pricesOf(snapshot)(asset);
        if (price?.gt(ZERO) && !isClose(rate, price))
          throw new SourceError(`The rate of ${asset} is more than 5% off its market price`);
        return rate;
      });
      const last = before?.positions.find((one) => one.asset === asset && one.rate)?.rate ?? null;
      rates.set(asset, told.data ?? last);
      if (told.error)
        error ??= new SourceError(
          `${told.error.message}: the income of ${asset} is counted by ${last ? "the rate of the snapshot before" : "its market price"}`,
        );
    }
    return {
      positions: snapshot.positions.map((one) => ({ ...one, rate: rates.get(one.asset) ?? null })),
      error,
    };
  },
});
export type RateUseCases = ReturnType<typeof rateUseCases>;
