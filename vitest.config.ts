import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/**/src/**/*.test.{ts,tsx}", "packages/brands/*.test.ts", "apps/**/src/**/*.test.ts", "tools/**/*.test.ts", "infra/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/*.db.test.ts"],
    environment: "node",
  },
});
