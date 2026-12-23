import { historyPath, Synced } from "@stackwatch/contract/sync";
import { exports } from "cloudflare:workers";

const SITE = "https://stackwatch.test";

/** A request to the API as the dashboard makes it, from the same site. */
export const api = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: object) =>
  exports.default.fetch(`${SITE}/api/${path}`, {
    method,
    headers: {
      ...(method !== "GET" && { Origin: SITE }),
      ...(body && { "Content-Type": "application/json" }),
    },
    ...(body && { body: JSON.stringify(body) }),
  });

/**
 * A sync as the dashboard's button does it, but a call is not repeated: gives back how the snapshot
 * went. `ask`: of a Worker with other exchanges.
 */
export async function sync(ask: (method: "POST", path: string) => Promise<Response> = api) {
  const response = await ask("POST", "sync");
  if (response.ok) {
    const { exchanges } = Synced.parse(await response.json());
    for (let exchange = 0; exchange < exchanges; exchange++)
      await ask("POST", historyPath(exchange, 1));
  }
  return response.status;
}
