import { exports } from "cloudflare:workers";
import { z } from "zod";

const Answer = z.object({
  result: z.object({
    content: z.tuple([z.object({ text: z.string() })]),
    isError: z.boolean().optional(),
  }),
});

/** A request to `/mcp`, with the token of vitest.config.ts unless the headers say otherwise. */
export const mcpRequest = (
  method: string,
  params: object = {},
  headers: Record<string, string> = { Authorization: "Bearer test-token" },
) =>
  new Request<unknown, IncomingRequestCfProperties>("https://stackwatch.test/mcp", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });

/** What the message of the answer says: it comes as a stream of one event. */
export async function messageOf(response: Response): Promise<unknown> {
  const [, data = ""] = (await response.text()).split("\ndata: ");
  return JSON.parse(data);
}

/** The text of a tool's answer, and whether it is an error. */
export async function callTool(name: string, args: object = {}) {
  const response = await exports.default.fetch(mcpRequest("tools/call", { name, arguments: args }));
  const { content, isError = false } = Answer.parse(await messageOf(response)).result;
  return { text: content[0].text, isError };
}

/** The answer of a tool that did not fail. */
export async function askTool(name: string, args: object = {}) {
  const { text, isError } = await callTool(name, args);
  if (isError) throw new Error(`${name}: ${text}`);
  return JSON.parse(text);
}
