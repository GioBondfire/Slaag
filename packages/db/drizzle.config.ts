import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: ["./src/schema/content/*.ts", "./src/schema/system.ts"],
  out: "./migrations",
  schemaFilter: ["content", "system"],
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://localhost:5432/slaag" },
});
