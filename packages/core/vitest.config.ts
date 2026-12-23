import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { name: "@stackwatch/core", root: import.meta.dirname, include: ["src/**/*.test.ts"] },
});
