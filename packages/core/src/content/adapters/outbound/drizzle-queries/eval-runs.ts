import { contentSchema as c } from "@slaag/db";
import { and, desc, eq } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { EvalRunReads } from "../../../application/ports/eval-runs.js";

/** Passing eval runs from content.eval_runs (written by the eval tooling; `passed` is "true"/"false"). */
export function drizzleEvalRuns(db: Db): EvalRunReads {
  const t = c.evalRuns;
  return {
    async passingRun(kind, route) {
      const [r] = await db
        .select({ id: t.id })
        .from(t)
        .where(and(eq(t.taskKind, kind), eq(t.provider, route.provider), eq(t.model, route.model), eq(t.promptVersion, route.promptVersion), eq(t.passed, "true")))
        .orderBy(desc(t.ranAt))
        .limit(1);
      return r?.id ?? null;
    },
  };
}
