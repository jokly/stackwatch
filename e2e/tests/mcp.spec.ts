import { expect, MCP_TOKEN, test } from "./stackwatch.ts";

// Only the built Worker shows that /mcp gets to it and not to the dashboard's page.
test("a client with the token gets an answer at /mcp, any other a 401", async ({ request }) => {
  const headers = { Accept: "application/json, text/event-stream" };
  const data = {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "get_portfolio_summary", arguments: {} },
  };

  expect((await request.post("/mcp", { headers, data })).status()).toBe(401);
  const answer = await request.post("/mcp", {
    headers: { ...headers, Authorization: `Bearer ${MCP_TOKEN}` },
    data,
  });
  expect(answer.status()).toBe(200);
  expect(await answer.text()).toContain(
    String.raw`{\"portfolio\":null,\"sources\":[{\"source\":\"bybit\"`,
  );
});
