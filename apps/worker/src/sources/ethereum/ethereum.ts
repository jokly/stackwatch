import { type Decimal, decimal, ZERO } from "@stackwatch/core/common/decimal";
import type { RateContract } from "@stackwatch/core/deposits/deposit";
import { SourceError } from "@stackwatch/core/sync/source";
import ky, { HTTPError } from "ky";
import { z } from "zod";
import type { RateSource } from "../../use-cases/rates.ts";

/** A public node: no key, a limit it does not name. It learns the contract of a token, no more. */
const HOST = "eth.drpc.org";
const NODE = `The Ethereum node ${HOST}`;
/** `convertToAssets(uint256)` of ERC-4626. */
const CONVERT = "0x07a2d13a";

/** One number of 32 bytes. An error of the node or the contract has no `result`. */
const Answer = z.object({ result: z.string().regex(/^0x[0-9a-f]{64}$/i) });

export const ethereum = (): RateSource => ({
  rate: async ({ contract, decimals, paidDecimals }: RateContract): Promise<Decimal> => {
    const one = (10n ** BigInt(decimals)).toString(16).padStart(64, "0");
    const answer = await ky
      .post(`https://${HOST}/`, {
        json: {
          jsonrpc: "2.0",
          id: 1,
          method: "eth_call",
          params: [{ to: contract, data: `${CONVERT}${one}` }, "latest"],
        },
        timeout: 10_000,
        retry: 0,
      })
      .json()
      .catch((error: unknown) => {
        throw new SourceError(
          error instanceof HTTPError
            ? `${NODE} answered HTTP ${error.response.status}`
            : `${NODE} did not answer`,
        );
      });
    const told = Answer.safeParse(answer);
    if (!told.success) throw new SourceError(`${NODE} told no rate`);
    const rate = decimal(BigInt(told.data.result).toString()).shiftedBy(-paidDecimals);
    if (!rate.gt(ZERO)) throw new SourceError(`${NODE} told a rate of zero`);
    return rate;
  },
});
