import { type Actor, actorRef, requireAdministrator } from "../../../../shared/kernel/actor.js";
import { BrandContentLicence } from "../../../domain/sources/brand-content-licence.js";
import { commit, type Deps } from "../../deps.js";
import type { BrandLicenceInput } from "./grant-brand-content-licence.js";

/** Removes a source from a brand (AC-C33). System administrator only. */
export const revokeBrandContentLicence =
  (deps: Deps) =>
  async (input: BrandLicenceInput): Promise<void> => {
    requireAdministrator(input.actor);
    await deps.uow.run(async (ctx) => {
      const licence = await ctx.repos.content.brandLicences.find(BrandContentLicence.licenceId(input.brandId, input.sourceDocumentId));
      if (!licence) return;
      licence.revoke(actorRef(input.actor), deps.clock.now());
      await commit(ctx, ctx.repos.content.brandLicences, licence);
    });
  };
