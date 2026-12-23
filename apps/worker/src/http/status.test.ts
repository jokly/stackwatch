import { env, exports } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import { describe, expect, it } from "vitest";
import { accounts, syncState } from "../db/schema.ts";

describe("GET /api/status", () => {
  it("gives each source's last success and the error that still stands", async () => {
    await drizzle(env.DB)
      .insert(accounts)
      .values({ id: "evm:0x1", type: "evm_wallet", name: "Main", address: "0x1", createdAt: 1 });
    await drizzle(env.DB)
      .insert(syncState)
      .values([
        { source: "zerion", lastError: "HTTP 503", lastErrorAt: 1_797_300_000_000 },
        {
          source: "bybit",
          lastError: "Bybit did not answer",
          lastErrorAt: 1_797_292_800_000,
          lastOkAt: 1_797_296_400_000,
        },
      ]);

    const response = await exports.default.fetch("https://stackwatch.test/api/status");

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      sources: [
        {
          source: "bybit",
          name: "Bybit",
          lastOkAt: 1_797_296_400_000,
          error: null,
          history: { complete: false, syncedTo: null },
          asksKey: true,
          key: null,
        },
        {
          source: "prices",
          name: "Prices",
          lastOkAt: null,
          error: null,
          history: null,
          asksKey: false,
          key: null,
        },
        {
          source: "zerion",
          name: "Zerion",
          lastOkAt: null,
          error: { message: "HTTP 503", at: 1_797_300_000_000 },
          history: null,
          asksKey: false,
          key: null,
        },
      ],
    });
  });
});
