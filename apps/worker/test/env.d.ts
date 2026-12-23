import type { D1Migration } from "cloudflare:test";

// Bindings only vitest.config.ts adds.
declare global {
  namespace Cloudflare {
    interface Env {
      TEST_MIGRATIONS: D1Migration[];
    }
  }
}
