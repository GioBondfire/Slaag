import { type Actor, requireCurator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import { commit, type Deps } from "../../deps.js";

export interface EditSeriesInput {
  actor: Actor;
  seriesId: string;
  name?: string;
  logoRef?: string | null;
  notes?: string;
}

/** Renames a series or edits its logo and notes. Curator. */
export const editSeries =
  (deps: Deps) =>
  async (input: EditSeriesInput): Promise<void> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const repo = ctx.repos.content.series;
      const series = await repo.load(input.seriesId);
      if (input.name !== undefined) {
        const clash = await repo.findByName(input.name);
        invariant(!clash || clash.id === series.id, "error.series.name_taken", { name: input.name });
      }
      series.edit({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.logoRef !== undefined ? { logoRef: input.logoRef } : {}),
        ...(input.notes !== undefined ? { notes: input.notes } : {}),
      });
      await commit(ctx, repo, series);
    });
  };
