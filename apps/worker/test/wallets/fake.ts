import { env } from "cloudflare:workers";
import { decimal } from "@stackwatch/core/common/decimal";
import { services } from "../../src/services.ts";
import type { WalletSource } from "../../src/use-cases/walletSource.ts";
import { apiOf } from "../exchange/fake.ts";

/** A source of wallets nobody has: 50 coins of a dollar each at any address, and no history. */
export const fakeWallets = (more: Partial<WalletSource> = {}): WalletSource => ({
  id: "tracker",
  name: "Tracker",
  missing: null,
  tokens: () =>
    Promise.resolve([
      {
        chain: "base",
        contract: "0x1234000000000000000000000000000000005678",
        symbol: "COIN",
        verified: true,
        type: "wallet",
        protocol: null,
        qty: decimal("50"),
        priceUsd: decimal("1"),
        valueUsd: decimal("50"),
        receipt: null,
      },
    ]),
  ...more,
});

/** `api` of a Worker without exchanges that reads its wallets from this source. */
export const apiReading = (source: WalletSource) => apiOf(services(env, [], source));
