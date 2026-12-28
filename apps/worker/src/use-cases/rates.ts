import type { Decimal } from "@stackwatch/core/common/decimal";
import { type RateContract, ratedIn } from "@stackwatch/core/deposits/deposit";
import type { Position } from "@stackwatch/core/portfolio/position";
import { SourceError } from "@stackwatch/core/sync/source";
import { attemptOf } from "./attempt.ts";

/** `sources/ethereum/ethereum.ts`: how much of its coin one share is worth. Throws a `SourceError`. */
export type RateSource = { rate(of: RateContract): Promise<Decimal> };

export const rateUseCases = (source: RateSource) => ({
  /**
   * The positions with the rates of the shares among them, one request for each token, none without
   * them. A rate that does not come is the one of `before`. `error`: what did not come, for the status.
   */
  rated: async (
    positions: Position[],
    before: Position[],
  ): Promise<{ positions: Position[]; error: SourceError | null }> => {
    let error: SourceError | null = null;
    const rates = new Map<string, Decimal | null>();
    for (const [asset, contract] of ratedIn(positions)) {
      const told = await attemptOf("rates", () => source.rate(contract));
      const last = before.find((one) => one.asset === asset && one.rate)?.rate ?? null;
      rates.set(asset, told.data ?? last);
      if (told.error)
        error ??= new SourceError(
          `${told.error.message}: the income of ${asset} is counted by ${last ? "the rate of the snapshot before" : "its market price"}`,
        );
    }
    return {
      positions: positions.map((one) => ({ ...one, rate: rates.get(one.asset) ?? null })),
      error,
    };
  },
});
export type RateUseCases = ReturnType<typeof rateUseCases>;
