import { drizzle } from "@slaag/db/orm";
import { Pool } from "pg";
import { afterAll, describe } from "vitest";
import type { Db } from "../shared/adapters/drizzle/types.js";
import { FixedClock } from "../shared/adapters/fakes/fakes.js";
import { DrizzleUsageLimits } from "./drizzle-usage-limits.js";
import { usageLimitsContract } from "./usage-limits.contract.js";

const url = process.env.DATABASE_URL;

describe.skipIf(!url)("usage limits on PostgreSQL", () => {
  const pool = url ? new Pool({ connectionString: url, max: 12 }) : undefined;
  afterAll(async () => pool?.end());
  usageLimitsContract("PostgreSQL", () => {
    const clock = new FixedClock();
    return { clock, limits: new DrizzleUsageLimits(drizzle(pool!) as unknown as Db, clock) };
  });
});
