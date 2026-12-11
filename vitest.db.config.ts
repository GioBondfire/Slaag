import { defineConfig } from "vitest/config";

/** Tests against a real PostgreSQL (DATABASE_URL, migrated). Run with `pnpm test:db`. */
export default defineConfig({
  test: {
    include: ["packages/**/src/**/*.db.test.ts", "apps/**/src/**/*.db.test.ts"],
    environment: "node",
    setupFiles: ["./test/db-setup.ts"],
    fileParallelism: false,
    testTimeout: 30_000,
  },
});
