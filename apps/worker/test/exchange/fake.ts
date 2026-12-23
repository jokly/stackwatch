import { env } from "cloudflare:workers";
import { decimal } from "@stackwatch/core/common/decimal";
import type { Balance } from "@stackwatch/core/portfolio/position";
import { httpApp } from "../../src/http/app.ts";
import { type Services, services } from "../../src/services.ts";
import type { Exchange } from "../../src/use-cases/exchange.ts";

/** An exchange nobody has, with these coins and nothing it can do but tell of them, unless `more` says so. */
export const fakeExchange = (
  coins: [asset: string, qty: string][] | Error,
  more: Partial<Exchange> = {},
): Exchange => ({
  id: "fake",
  name: "Fake",
  balances: () =>
    coins instanceof Error
      ? Promise.reject(coins)
      : Promise.resolve(
          coins.map(([asset, qty]): Balance => ({ asset, qty: decimal(qty), valueUsd: null })),
        ),
  ...more,
});

/** `api` of a Worker with these exchanges, whatever keys the environment has. */
export const apiWith = (...exchanges: Exchange[]) => apiOf(services(env, exchanges));

export const apiOf =
  (app: Services) =>
  async (method: "GET" | "POST", path: string, body?: object): Promise<Response> =>
    httpApp(app).request(`https://stackwatch.test/api/${path}`, {
      method,
      headers: {
        Origin: "https://stackwatch.test",
        ...(body && { "Content-Type": "application/json" }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
