import { defineConfig } from "drizzle-kit";

// Only generates SQL from the schema; `cf d1 migrations apply` runs it.
export default defineConfig({
  dialect: "sqlite",
  schema: "./src/db/schema.ts",
  out: "./migrations",
});
