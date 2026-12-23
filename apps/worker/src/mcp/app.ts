import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import type { Services } from "../services.ts";
import { addAssetTools } from "./assets.ts";
import { addMoveTools } from "./moves.ts";
import { addPortfolioTools } from "./portfolio.ts";
import { addTradeTools } from "./trades.ts";

export const MCP_PATH = "/mcp";

/**
 * `/mcp`: the tools for Claude Code, all of them only read. Cloudflare Access lets this path
 * through, so the token is all that closes it: without one set nobody gets in.
 */
export function mcpApp(services: Services, token: string | undefined) {
  const handler = createMcpHandler(() => server(services), {
    onerror: (error) => console.error("MCP:", error.message),
  });
  return {
    fetch: async (request: Request): Promise<Response> =>
      (await isAllowed(request, token?.trim()))
        ? handler.fetch(request)
        : Response.json(
            { error: "Unauthorized" },
            { status: 401, headers: { "WWW-Authenticate": "Bearer" } },
          ),
  };
}

/** Every request gets one of its own: there are no sessions. */
function server(services: Services): McpServer {
  const mcp = new McpServer(
    { name: "stackwatch", title: "stackwatch", version: "1.0.0" },
    {
      instructions:
        "The user's own crypto portfolio, read only: what it holds, what it is worth, its PnL, history and trades. Nothing here can trade, move money or change a record.",
      // The list never changes: no client has to keep a connection open to hear of it.
      capabilities: { tools: { listChanged: false } },
    },
  );
  addPortfolioTools(mcp, services);
  addAssetTools(mcp, services);
  addTradeTools(mcp, services);
  addMoveTools(mcp, services);
  return mcp;
}

/** Hashes are compared: `timingSafeEqual` takes equal lengths, and the length is a secret too. */
async function isAllowed(request: Request, token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const [, sent = ""] = /^Bearer +(.*)$/i.exec(request.headers.get("Authorization") ?? "") ?? [];
  const [given, expected] = await Promise.all([hash(sent), hash(token)]);
  return crypto.subtle.timingSafeEqual(given, expected);
}
const hash = (text: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
