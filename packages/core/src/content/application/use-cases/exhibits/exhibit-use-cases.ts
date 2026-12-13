import { type Actor, actorRef, requireCurator, requireSystemOrCurator } from "../../../../shared/kernel/actor.js";
import type { ExhibitType } from "../../../domain/facts/value-objects/index.js";
import { commit, type Deps } from "../../deps.js";
import { withAiDispatch } from "../../services/ai-dispatch.js";
import { recalculate } from "../../services/catalogue-recalculation.js";
import { submitForReview } from "../../services/review-submission.js";

/** Edits an exhibit's type, caption or linked facts. Curator. */
export const editExhibit =
  (deps: Deps) =>
  async (input: { actor: Actor; exhibitId: string; type?: ExhibitType; caption?: string; linkedFactIds?: string[] }): Promise<void> => {
    requireCurator(input.actor);
    await deps.uow.run(async (ctx) => {
      const e = await ctx.repos.content.exhibits.load(input.exhibitId);
      e.edit(
        { ...(input.type ? { type: input.type } : {}), ...(input.caption !== undefined ? { caption: input.caption } : {}), ...(input.linkedFactIds ? { linkedFactIds: input.linkedFactIds } : {}) },
        deps.clock.now(),
      );
      await commit(ctx, ctx.repos.content.exhibits, e);
      await recalculate(ctx, deps, "exhibit_alternative", e.id);
    });
  };

/**
 * Uploads an open alternative for a closed-source exhibit (Slaag's own drawing); it is reviewed
 * like any other item before learners see it. Curator.
 */
export const uploadExhibitAlternative =
  (deps: Deps) =>
  async (input: { actor: Actor; exhibitId: string; image: Uint8Array; contentType: string; description: string }): Promise<{ version: number }> => {
    requireCurator(input.actor);
    const mediaRef = await deps.media.putPrivate(input.image, input.contentType);
    const by = actorRef(input.actor);
    return withAiDispatch(deps, async (ctx, queue) => {
      const r = ctx.repos.content;
      const e = await r.exhibits.load(input.exhibitId);
      const n = e.propose({ mediaRef, description: input.description }, by, deps.clock.now());
      const source = await r.sourceDocuments.load(e.sourceDocumentId);
      await submitForReview(ctx, deps, e, n, { itemKind: "exhibit_alternative", sourceDocumentId: e.sourceDocumentId, subject: source.subject }, by, { reviewKind: "anchor", pageImageRef: e.mediaRef, facts: [] }, queue);
      await commit(ctx, r.exhibits, e);
      return { version: n };
    });
  };

/**
 * After commit, on ExhibitMediaChanged (R16): the object learners may see is copied to the public
 * area and every other object of the exhibit is removed from it (and purged from the CDN). Reads
 * the current state, so a late or repeated event does the right thing. Job / event handler.
 */
export const syncExhibitMedia =
  (deps: Deps) =>
  async (input: { actor: Actor; exhibitId: string }): Promise<{ published: string | null }> => {
    requireSystemOrCurator(input.actor);
    const { refs, wanted } = await deps.uow.run(async (ctx) => {
      const exhibit = await ctx.repos.content.exhibits.load(input.exhibitId);
      const source = await ctx.repos.content.sourceDocuments.load(exhibit.sourceDocumentId);
      return { refs: exhibit.allMediaRefs, wanted: exhibit.learnerMediaRef(source.isOpen) };
    });
    // Outside calls only after the transaction (R20).
    for (const ref of refs) if (ref !== wanted) await deps.media.unpublish(ref);
    if (wanted) await deps.media.publish(wanted);
    return { published: wanted };
  };
