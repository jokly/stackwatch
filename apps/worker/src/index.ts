import { Counted } from "@stackwatch/contract/snapshots";
import { historyPath, SYNC_CALLS, syncPath } from "@stackwatch/contract/sync";
import { exports } from "cloudflare:workers";
import { httpApp } from "./http/app.ts";
import { MCP_PATH, mcpApp } from "./mcp/app.ts";
import { services } from "./services.ts";

/**
 * 24 snapshots each: a backlog of 480 an hour, after a trade of the past or the first deploy. With the
 * sync, 4 calls and 4 more for each exchange, within the 50 requests a call may send.
 */
const COUNT_CALLS = 20;

const post = (path: string) =>
  exports.default.fetch(`https://stackwatch/api/${path}`, {
    method: "POST",
    // The API takes a POST only from its own site.
    headers: { Origin: "https://stackwatch" },
  });

/** Again while a source refuses the place the call runs in. `path`: of each call, from the first. */
async function untilAnswered(path: (call: number) => string): Promise<void> {
  for (let call = 1; ; call++) {
    const response = await post(path(call));
    // Nobody needs it, but Cloudflare logs a call whose answer is left unread as canceled.
    await response.arrayBuffer();
    if (response.ok) return;
    if (response.status !== 503 || call >= SYNC_CALLS)
      throw new Error(`The sync broke: ${path(call)}, HTTP ${response.status}`);
  }
}

const snapshot = () => untilAnswered(syncPath);
const history = (exchange: number) => untilAnswered((call) => historyPath(exchange, call));

/** Each call has a CPU time of its own: the sums of the charts are counted a part a call. */
async function count() {
  for (let call = 1; call <= COUNT_CALLS; call++) {
    const response = await post("snapshots/count");
    if (!response.ok) throw new Error(`Counting the charts broke: HTTP ${response.status}`);
    if (!Counted.parse(await response.json()).more) return;
  }
}

/** `fetch` runs only for the paths in `runWorkerFirst` (cloudflare.config.ts). */
export default {
  fetch: (request, env, ctx): Response | Promise<Response> =>
    new URL(request.url).pathname === MCP_PATH
      ? mcpApp(services(env), env.MCP_TOKEN).fetch(request)
      : httpApp(services(env)).fetch(request, env, ctx),

  /**
   * Syncs through its own `fetch`, as the dashboard would: `placement` holds only there, and
   * a repeat within one call does not get past a block, a new call does. About one in fifteen
   * is blocked.
   */
  scheduled: async (_controller, env) => {
    // Each part goes on after one that broke: another exchange, and the charts, which a trade written
    // by hand has made some to count of.
    const broken: unknown[] = [];
    const note = (error: unknown) => void broken.push(error);
    const { exchanges } = services(env).sync;
    await snapshot().catch(note);
    for (let exchange = 0; exchange < exchanges; exchange++) await history(exchange).catch(note);
    await count();
    if (broken.length > 0) throw broken[0];
  },
} satisfies ExportedHandler<Env>;
