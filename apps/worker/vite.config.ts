import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import { cloudflare, type CloudflareConfig } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { bindings } from "cf/config";
import { defineConfig } from "vite";

/** The plugin takes only secrets from `.dev.vars`, and the address of Bybit is a text. */
function localBybit() {
  const file = join(import.meta.dirname, ".dev.vars");
  const base = existsSync(file) && parseEnv(readFileSync(file, "utf8"))["BYBIT_API_BASE"];
  return base ? { BYBIT_API_BASE: bindings.text(base) } : undefined;
}

/** `pnpm demo`: another Worker with the same settings, but a database of its own and no secrets. */
const demoOf = ({ worker, ...loaded }: CloudflareConfig): CloudflareConfig => ({
  ...loaded,
  worker: {
    ...worker,
    entrypoint: join(import.meta.dirname, "demo/index.ts"),
    env: {
      DB: bindings.d1({ name: "demo" }),
      // Nobody's address, should a request ever get out.
      BYBIT_API_BASE: bindings.text("https://demo.invalid"),
    },
  },
});

// Tests have a config of their own (vitest.config.ts): this plugin starts a Worker.
export default defineConfig(({ command, mode }) => {
  // Never of a build, whatever its mode.
  const isDemo = command === "serve" && mode === "demo";
  // Or Miniflare asks Cloudflare where this machine is.
  if (isDemo) process.env["CLOUDFLARE_CF_FETCH_ENABLED"] = "false";
  return {
    // The demo does not open `.dev.vars`.
    ...(isDemo && { envDir: false as const }),
    plugins: [
      react(),
      tailwindcss(),
      cloudflare({
        persistState: !isDemo,
        // Those of `pnpm dev` stay.
        types: { generate: !isDemo },
        // Only for `pnpm dev`: a deploy gets it from `--secrets-file`.
        config: (loaded) =>
          isDemo
            ? demoOf(loaded)
            : command === "serve"
              ? {
                  ...loaded,
                  worker: { ...loaded.worker, env: { ...loaded.worker.env, ...localBybit() } },
                }
              : loaded,
      }),
    ],
  };
});
