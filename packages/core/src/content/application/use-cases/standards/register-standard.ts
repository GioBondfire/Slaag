import { type Actor, requireCurator } from "../../../../shared/kernel/actor.js";
import type { Openness } from "../../../domain/sources/openness.js";
import { Standard } from "../../../domain/standards/standard.js";
import { commit, type Deps } from "../../deps.js";

export interface RegisterStandardInput {
  actor: Actor;
  name: string;
  levelNames: string[];
  mappingDepth: number;
  openness: Openness;
}

/** Creates a standard (e.g. CAPS); a revision that matters is registered as a separate standard. Curator. */
export const registerStandard =
  (deps: Deps) =>
  async (input: RegisterStandardInput): Promise<{ standardId: string }> => {
    requireCurator(input.actor);
    return deps.uow.run(async (ctx) => {
      const s = Standard.register(deps.ids.next("std"), { name: input.name, levelNames: input.levelNames, mappingDepth: input.mappingDepth, openness: input.openness });
      await commit(ctx, ctx.repos.content.standards, s);
      return { standardId: s.id };
    });
  };
