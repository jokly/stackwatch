import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests of the production build (`pnpm build` first; the root
 * `test:e2e` does it), in a headless browser. Each test starts with an empty,
 * migrated database (tests/stackwatch.ts).
 * No retries: a test that passes only sometimes is a bug to fix, not to repeat.
 */
export default defineConfig({
  testDir: "./tests",
  outputDir: "./test-results",
  timeout: 30_000,
  // The whole run: a hang ends with a report of where it stood.
  globalTimeout: 10 * 60_000,
  retries: 0,
  // Several agents share the machine. Each worker has a server of its own.
  workers: 2,
  fullyParallel: true,
  forbidOnly: true,
  reporter: [["list"]],
  use: {
    browserName: "chromium",
    // On Linux hinting rounds each letter to whole pixels: text is wider there than on a phone.
    launchOptions: { args: ["--font-render-hinting=none"] },
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
