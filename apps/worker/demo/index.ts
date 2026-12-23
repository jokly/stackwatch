/// <reference types="vite/client" />
import { httpApp } from "../src/http/app.ts";
import { demoAt, live } from "./fill.ts";

/**
 * `pnpm demo`: the app with a made-up portfolio, on this machine only. `vite.config.ts` puts this in
 * place of `src/index.ts`, with a database in memory; no build has it.
 */
const migrations = import.meta.glob<string>("../migrations/*.sql", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** Once: a change of the code does not empty the database, and a new migration needs a restart. */
async function migrate(DB: D1Database): Promise<void> {
  if (await DB.prepare("SELECT 1 FROM sqlite_master WHERE name = 'snapshots'").first()) return;
  const files = Object.entries(migrations).toSorted(([a], [b]) => a.localeCompare(b));
  const queries = files.flatMap(([, sql]) => sql.split("--> statement-breakpoint"));
  await DB.batch(queries.map((query) => DB.prepare(query)));
}

/** What the next request waits for. A change of the code makes this module anew, but not `globalThis`. */
const queue: typeof globalThis & { demo?: Promise<unknown> } = globalThis;

export default {
  /** There is no cron here: a request first does what it would have done by now, one at a time. */
  fetch: async (request, env, ctx) => {
    const now = Date.now();
    const lived = (queue.demo ?? Promise.resolve()).then(async () => {
      await migrate(env.DB);
      return live(env, now);
    });
    queue.demo = lived.catch(() => {});
    // The next ones wait for it, also when the browser has left.
    ctx.waitUntil(queue.demo);
    return httpApp(demoAt(env, now, await lived)).fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
