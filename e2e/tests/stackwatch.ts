import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestServer, type TestServer } from "@cloudflare/test-server";
import type { D1Database } from "@cloudflare/workers-types";
import { test as base } from "@playwright/test";

export { expect } from "@playwright/test";

const project = join(import.meta.dirname, "../../apps/worker");

/** What the sources answer in this test, by the path of the address, with `?<category>` if it has one. */
type Recorded = Record<string, object>;
const NOTHING = { retCode: 0, result: { list: [] } };
const NO_ROWS = { retCode: 0, result: { rows: [], nextPageCursor: "" } };
/**
 * Nothing in Earn, no interest, no deposits or withdrawals, no contract of a coin off the spot, one
 * rate of sUSDS: a test that is about them says otherwise.
 */
const NO_EARN: Recorded = {
  "/v5/earn/position": NOTHING,
  "/v5/earn/yield": NOTHING,
  "/v5/account/transaction-log": NOTHING,
  "/v5/asset/deposit/query-record": NO_ROWS,
  "/v5/asset/deposit/query-internal-record": NO_ROWS,
  "/v5/asset/withdraw/query-record": NO_ROWS,
  "/v5/asset/coin/query-info": NO_ROWS,
  // The Ethereum node: a share of sUSDS is worth 1.12 USDS.
  "/": {
    jsonrpc: "2.0",
    id: 1,
    result: `0x${(1_120n * 10n ** 15n).toString(16).padStart(64, "0")}`,
  },
};
let recorded: Recorded = {};

/** A request the Worker makes to a source goes through this process's `fetch`: none gets out. */
function fenceNetwork() {
  globalThis.fetch = (input) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const category = url.searchParams.get("category");
    const answer = recorded[`${url.pathname}?${category}`] ?? recorded[url.pathname];
    if (answer) return Promise.resolve(Response.json(answer));
    return Promise.reject(new Error(`a request to ${url.host}: tests use recorded responses`));
  };
}

const text = (value: string) => ({ type: "text" as const, value });
export const MCP_TOKEN = "test-token";
/** Over a developer's .dev.vars. */
const NO_REAL_KEY = {
  BYBIT_API_BASE: text("https://bybit.test"),
  MCP_TOKEN: text(MCP_TOKEN),
};
const KEYS = {
  BYBIT_API_KEY: text("test-key"),
  BYBIT_API_SECRET: text("test-secret"),
  ZERION_API_KEY: text("test-key"),
};

/**
 * A copy of the build that also has the secrets the config does not declare (see there): a deployed
 * Worker has them, but nothing can be given here to a name that is not declared.
 */
async function builtWith(secrets: string[]): Promise<string> {
  const copy = await mkdtemp(join(tmpdir(), "stackwatch-e2e-"));
  const output = ".cloudflare/output";
  await cp(join(project, output), join(copy, output), { recursive: true });
  const file = join(copy, output, "v1/workers/default/worker.config.json");
  const config = JSON.parse(await readFile(file, "utf8"));
  for (const name of secrets) config.env[name] = { type: "secret" };
  await writeFile(file, JSON.stringify(config));
  return copy;
}

/** Bybit as it is after its first sync, and up to when its histories are loaded. */
export const bybitLoaded = (db: D1Database, upTo: { trades?: number; moves?: number } = {}) => [
  db.prepare(
    `INSERT INTO accounts (id, type, name, created_at)
     VALUES ('bybit', 'exchange', 'Bybit', 0), ('bybit-earn', 'exchange', 'Bybit Earn', 0)`,
  ),
  ...Object.entries(upTo).map(([history, at]) =>
    db
      .prepare(
        "INSERT INTO histories (exchange, history, cursor, synced_to) VALUES ('bybit', ?, ?, ?)",
      )
      .bind(history, String(at), at),
  ),
];

interface Site {
  url: string;
  db: D1Database;
}

/** The built Worker with the dashboard, its database empty and migrated before each test. */
export const test = base.extend<
  { site: Site; db: D1Database; sources: Recorded },
  { server: TestServer; keys: boolean }
>({
  /** Whether the Worker has the keys of Bybit and Zerion. */
  keys: [true, { option: true, scope: "worker" }],
  server: [
    async ({ keys }, provide) => {
      fenceNetwork();
      const projectDir = await builtWith(keys ? Object.keys(KEYS) : []);
      const envOverrides = { ...NO_REAL_KEY, ...(keys ? KEYS : {}) };
      const server = createTestServer({ workers: [{ projectDir, envOverrides }] });
      await server.listen();
      await provide(server);
      await server.close();
      await rm(projectDir, { recursive: true });
    },
    { scope: "worker" },
  ],
  site: [
    async ({ server }, provide, testInfo) => {
      const worker = server.getWorker();
      await worker.applyD1Migrations("DB", { dir: join(project, "migrations") });
      const { DB } = await worker.getEnv<{ DB: D1Database }>();
      // Asked for each test: the reset after the last one may have moved the server.
      const { url } = await server.listen();
      await provide({ url: url.href, db: DB });
      if (testInfo.status !== testInfo.expectedStatus) server.debug();
      await server.reset();
    },
    { auto: true },
  ],
  // A test fills it in.
  sources: async ({}, provide) => {
    recorded = { ...NO_EARN };
    await provide(recorded);
    recorded = {};
  },
  db: ({ site }, provide) => provide(site.db),
  baseURL: ({ site }, provide) => provide(site.url),
});
