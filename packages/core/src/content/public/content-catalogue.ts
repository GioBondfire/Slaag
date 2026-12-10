import type { Actor } from "../../shared/kernel/actor.js";
import type { ContentApplication } from "../application/content-application.js";
import type { SessionConstraints } from "../application/ports/read-models.js";
import type { Scope } from "../domain/facts/value-objects/index.js";
import type { AnchorPreference } from "./catalogue-contract/anchor-preference.js";
import type { FactLineageRef, FactRef } from "./catalogue-contract/fact-ref.js";
import type { LiveQuestion } from "./catalogue-contract/live-question.js";

export type { Scope, SessionConstraints };

/**
 * ContentCatalogue: what Prep (and Account) may ask of Content, in-process. Reads come from the
 * live catalogue projection and always apply the brand's content licences; nothing here returns
 * verbatim text or page images (AC-C24).
 */
export interface ContentCatalogue {
  /** Live facts in a scope (index nodes or page ranges of one source), with effective importance. */
  resolveScope(brandId: string, scope: Scope, preference?: AnchorPreference): Promise<FactRef[]>;
  /** Live questions on these facts, anchored in this source, for a practice session. */
  sessionBundle(brandId: string, sourceDocumentId: string, factIds: readonly string[], constraints?: SessionConstraints): Promise<LiveQuestion[]>;
  /** Where retired facts went (merged into / split into), so Prep can carry learner state over. */
  lineage(factIds: readonly string[]): Promise<FactLineageRef[]>;
  /** A parent or child reports a problem with a question (AC-C21). */
  reportProblem(actor: Actor, questionId: string, reason: string): Promise<{ reportId: string }>;
}

export function contentCatalogue(content: ContentApplication): ContentCatalogue {
  return {
    resolveScope: (brandId, scope, preference) => content.catalogue.resolveScope(brandId, scope, preference),
    sessionBundle: (brandId, sourceDocumentId, factIds, constraints = {}) => content.catalogue.sessionBundle(brandId, sourceDocumentId, factIds, constraints),
    lineage: (factIds) => content.catalogue.lineage(factIds),
    reportProblem: async (actor, questionId, reason) => {
      const { reportId } = await content.reportProblem({ actor, questionId, reason });
      return { reportId };
    },
  };
}
