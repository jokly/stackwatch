import { exports } from "cloudflare:workers";
import { expect, it } from "vitest";

it("answers an unknown API path with a JSON 404, not the app's page", async () => {
  const response = await exports.default.fetch("https://stackwatch.test/api/nope");
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Not found" });
});

it("a request out of the Worker does not leave the test", async () => {
  const response = await fetch("https://api.bybit.com/v5/market/time");
  expect(response.status).toBe(500);
  expect(await response.text()).toContain("a request to api.bybit.com");
});
