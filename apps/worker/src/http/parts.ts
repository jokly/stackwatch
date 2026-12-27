import type { PositionParts } from "@stackwatch/contract/assets";
import { CHAINS } from "@stackwatch/core/assets/chain";
import { contractUrl } from "@stackwatch/core/assets/token";
import type { Position } from "@stackwatch/core/portfolio/position";

/** The page is of the share token, which is the deposit itself; without one, of the coin. */
export const partsText = (parts: Position["parts"]): PositionParts =>
  parts?.map(({ chain, qty, contract, receipt, receiptName }) => {
    const shown = receipt ?? contract;
    return {
      chain: CHAINS[chain].name,
      qty: qty.toFixed(),
      name: receiptName,
      url: shown ? contractUrl(chain, shown) : null,
    };
  }) ?? null;
