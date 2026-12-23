import { expect, it } from "vitest";
import { STABLES } from "./asset.ts";
import { CHAINS } from "./chain.ts";

const COINS = Object.values(CHAINS).map(({ coin }) => coin);

it.each(Object.values(CHAINS))(
  "$name can be looked up by: addresses in lower case, names the portfolio knows",
  ({ explorer, contracts }) => {
    expect(explorer).toMatch(/^https:\/\/[^/]+$/);
    for (const [address, asset] of Object.entries(contracts)) {
      expect(address).toMatch(/^0x[0-9a-f]{40}$/);
      expect([...STABLES, ...COINS]).toContain(asset);
    }
  },
);
