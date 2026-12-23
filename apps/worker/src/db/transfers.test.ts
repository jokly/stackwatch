import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { expect, it } from "vitest";
import { d1Wallets } from "./accounts.ts";
import { d1FoundTransfers } from "./transfers.ts";

// Through the Worker, four wallets would wait for Zerion's pace in real time.
it("the wallet asked about longest ago comes first, whatever happened to it", async () => {
  const db = drizzle(env.DB);
  const wallets = d1Wallets(db);
  const found = d1FoundTransfers(db);
  for (const digit of ["1", "2", "3"])
    await wallets.connect({ accountId: `evm:0x${digit}`, address: `0x${digit}`, name: digit }, 0);
  const order = async () => (await found.wallets()).map(({ name }) => name);
  expect(await order()).toEqual(["1", "2", "3"]);

  const nothing = { transfers: [], unmatched: [] };
  // The first failed and the second was read: both wait behind the third, which was never asked.
  await found.add("evm:0x1", nothing, { syncedTo: null, span: 1, askedAt: 10 });
  await found.add("evm:0x2", nothing, { syncedTo: 5, span: 1, askedAt: 10 });
  expect(await order()).toEqual(["3", "1", "2"]);
  await found.add("evm:0x3", nothing, { syncedTo: 5, span: 1, askedAt: 20 });
  expect(await order()).toEqual(["1", "2", "3"]);
});
