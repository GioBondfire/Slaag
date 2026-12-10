import { type Actor, requireCurator } from "../../../../shared/kernel/actor.js";
import type { Openness } from "../../../domain/sources/openness.js";
import { SourceDocument } from "../../../domain/sources/source-document.js";
import { commit, type Deps } from "../../deps.js";

export interface RegisterSourceDocumentInput {
  actor: Actor;
  title: string;
  seriesId: string;
  edition?: string | null;
  isbn?: string | null;
  grade: number;
  subject: string;
  language: string;
  coverRef?: string | null;
  openness: Openness;
}

/** Creates a textbook record in a series (AC-C1). Curator. */
export const registerSourceDocument =
  (deps: Deps) =>
  async (input: RegisterSourceDocumentInput): Promise<{ sourceDocumentId: string }> => {
    requireCurator(input.actor);
    return deps.uow.run(async (ctx) => {
      await ctx.repos.content.series.load(input.seriesId);
      const doc = SourceDocument.register(deps.ids.next("src"), {
        type: "textbook",
        title: input.title,
        seriesId: input.seriesId,
        grade: input.grade,
        subject: input.subject,
        language: input.language,
        openness: input.openness,
        edition: input.edition ?? null,
        isbn: input.isbn ?? null,
        coverRef: input.coverRef ?? null,
      });
      await commit(ctx, ctx.repos.content.sourceDocuments, doc);
      return { sourceDocumentId: doc.id };
    });
  };
