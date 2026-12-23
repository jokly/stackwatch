import { defineConfig } from "vitest/config";

// Each package has a config of its own: vitest started in its folder runs the same way.
export default defineConfig({
  test: {
    projects: [
      "packages/*/vitest.config.ts",
      "apps/*/vitest.config.ts",
      "scripts/vitest.config.ts",
    ],
  },
});
