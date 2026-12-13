import type { PgDatabase, PgQueryResultHKT } from "@slaag/db/orm";

/** A Drizzle database or transaction (repositories work on either). */
// biome-ignore lint: schema-agnostic
export type Db = PgDatabase<PgQueryResultHKT, any, any>;
