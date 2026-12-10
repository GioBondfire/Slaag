import { type Actor, requireCurator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import { Series } from "../../../domain/sources/series.js";
import { commit, type Deps } from "../../deps.js";

export interface RegisterSeriesInput {
  actor: Actor;
  name: string;
  logoRef?: string | null;
  notes?: string;
}

/** Creates a series (unique name). Curator. */
export const registerSeries =
  (deps: Deps) =>
  async (input: RegisterSeriesInput): Promise<{ seriesId: string }> => {
    requireCurator(input.actor);
    return deps.uow.run(async (ctx) => {
      const repo = ctx.repos.content.series;
      invariant(!(await repo.findByName(input.name)), "error.series.name_taken", { name: input.name });
      const series = Series.register(deps.ids.next("series"), input.name, input.logoRef ?? null, input.notes ?? "");
      await commit(ctx, repo, series);
      return { seriesId: series.id };
    });
  };
