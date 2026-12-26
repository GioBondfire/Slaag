import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: ["./src/schema/content/*.ts", "./src/schema/identity/*.ts", "./src/schema/system.ts"],
  out: "./migrations",
  schemaFilter: ["content", "identity", "system"],
  dbCredentials: { url: process.env.DATABASE_URL ?? "postgres://localhost:5432/slaag" },
});
