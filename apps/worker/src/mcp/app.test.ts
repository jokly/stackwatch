import { createExecutionContext } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { expect, it } from "vitest";
import { callTool, mcpRequest, messageOf } from "../../test/mcp.ts";
import worker from "../index.ts";

const list = (headers?: Record<string, string>) =>
  exports.default.fetch(mcpRequest("tools/list", {}, headers));

it("lets in only who has the token", async () => {
  expect((await list()).status).toBe(200);
  expect((await list({ Authorization: "bearer test-token" })).status).toBe(200);
  const strangers: Record<string, string>[] = [
    {},
    { Authorization: "Bearer" },
    { Authorization: "Bearer test-toke" },
    { Authorization: "Bearer test-token2" },
    { Authorization: "Basic test-token" },
    { Authorization: "test-token" },
  ];
  for (const headers of strangers) {
    const response = await list(headers);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Unauthorized" });
  }
});

it("is closed for everybody while there is no token", async () => {
  for (const MCP_TOKEN of [undefined, "", " "])
    for (const Authorization of ["", "Bearer", "Bearer ", "Bearer undefined"]) {
      const request = mcpRequest("tools/list", {}, { Authorization });
      // An instance without the secret has no such binding, whatever the type says.
      const closed = { ...env, MCP_TOKEN } as Env;
      const response = await worker.fetch(request, closed, createExecutionContext());
      expect(response.status).toBe(401);
    }
});

it("says of every tool that it only reads", async () => {
  expect(await messageOf(await list())).toMatchObject({
    result: {
      tools: [
        { name: "get_portfolio_summary", annotations: { readOnlyHint: true } },
        { name: "get_positions", annotations: { readOnlyHint: true } },
        { name: "get_history", annotations: { readOnlyHint: true } },
        { name: "get_pnl", annotations: { readOnlyHint: true } },
        { name: "list_trades", annotations: { readOnlyHint: true } },
        { name: "list_deposits_withdrawals", annotations: { readOnlyHint: true } },
      ],
    },
  });
});

it("says what is wrong with what was asked", async () => {
  expect(await callTool("get_pnl", { from: "2026-12-16", to: "2026-12-01" })).toEqual({
    isError: true,
    text: "The period has to start before it ends",
  });
  const wrong = await callTool("get_history", { from: "yesterday" });
  expect(wrong.isError).toBe(true);
  expect(wrong.text).toContain("from: Give a day like 2026-12-01");
  // Left without a word it would look as if it was counted.
  expect((await callTool("get_pnl", { coin: "BTC" })).text).toContain('"coin"');
});

it("keeps to itself what broke", async () => {
  await env.DB.exec("DROP TABLE snapshot_positions");
  expect(await callTool("get_positions")).toEqual({
    isError: true,
    text: "Something broke on the server",
  });
});
