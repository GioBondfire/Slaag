import { pgSchema, timestamp } from "drizzle-orm/pg-core";

/** Identity & Access's PostgreSQL schema: every Identity table is `identity.<name>`. */
export const identity = pgSchema("identity");

export const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });
