/**
 * Drizzle as the rest of the monorepo sees it: re-exported from here so every package uses this
 * package's single drizzle-orm instance (one set of peer dependencies, one type identity).
 */
export * from "drizzle-orm";
export type { PgDatabase, PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core";
export { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
