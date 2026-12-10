import { type Actor, actorRef, requireAdministrator } from "../../../../shared/kernel/actor.js";
import { BrandContentLicence } from "../../../domain/sources/brand-content-licence.js";
import { commit, type Deps } from "../../deps.js";

export interface BrandLicenceInput {
  actor: Actor;
  brandId: string;
  sourceDocumentId: string;
}

/** Adds a source (textbook or standard document) to a brand; overlap allowed (AC-C33). System administrator only. */
export const grantBrandContentLicence =
  (deps: Deps) =>
  async (input: BrandLicenceInput): Promise<void> => {
    requireAdministrator(input.actor);
    await deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      await r.sourceDocuments.load(input.sourceDocumentId);
      const by = actorRef(input.actor);
      const at = deps.clock.now();
      const licence =
        (await r.brandLicences.find(BrandContentLicence.licenceId(input.brandId, input.sourceDocumentId))) ??
        BrandContentLicence.create(input.brandId, input.sourceDocumentId, by, at);
      licence.grant(by, at);
      await commit(ctx, r.brandLicences, licence);
    });
  };
