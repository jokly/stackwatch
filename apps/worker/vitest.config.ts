import { join } from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

const root = import.meta.dirname;

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      config: true,
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations(join(root, "migrations")),
          // Over a developer's .dev.vars: no real key gets into a test.
          BYBIT_API_BASE: "https://bybit.test",
          BYBIT_API_KEY: "test-key",
          BYBIT_API_SECRET: "test-secret",
          MCP_TOKEN: "test-token",
          ZERION_API_KEY: "test-key",
        },
        // Tests never reach Bybit or Zerion: a request out of the Worker gets a 500 with this text.
        outboundService: (request: { url: string }) => {
          throw new Error(
            `a request to ${new URL(request.url).host}: tests use recorded responses`,
          );
        },
      },
    })),
  ],
  test: {
    name: "@stackwatch/worker",
    root,
    include: ["src/**/*.test.ts", "demo/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
  },
});
