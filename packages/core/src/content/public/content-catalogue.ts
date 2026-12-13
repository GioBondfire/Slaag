import type { Actor } from "../../shared/kernel/actor.js";
import type { ContentApplication } from "../application/content-application.js";
import type { SessionConstraints } from "../application/ports/read-models.js";
import type { Scope } from "../domain/facts/value-objects/index.js";
import type { AnchorPreference } from "../domain/facts/anchor-preference.js";
import type { FactLineageRef } from "../domain/catalogue/fact-ref.js";
import type { ScopeResolution } from "../domain/catalogue/scope-resolution.js";
import type { LiveQuestion } from "../domain/catalogue/live-question.js";

export type { Scope, SessionConstraints };

/**
 * ContentCatalogue: what Prep (and Account) may ask of Content, in-process. Reads come from the
 * live catalogue projection and always apply the brand's content licences; nothing here returns
 * verbatim text or page images (AC-C24).
 */
export interface ContentCatalogue {
  /**
   * Live facts in a scope (index nodes or page ranges of one source), with effective importance,
   * and which parts are covered or not available yet (AC-C39, R2). The brand comes from the
   * signed-in session (R15).
   */
  resolveScope(brandId: string, scope: Scope, preference?: AnchorPreference): Promise<ScopeResolution>;
  /** Live questions, anchored in this source, whose facts are all among `factIds` (R3), for a practice session. */
  sessionBundle(brandId: string, sourceDocumentId: string, factIds: readonly string[], constraints?: SessionConstraints): Promise<LiveQuestion[]>;
  /** Where retired facts went (merged into / split into), so Prep can carry learner state over. */
  lineage(brandId: string, factIds: readonly string[]): Promise<FactLineageRef[]>;
  /**
   * A parent or child reports a problem with a question version served to that child in a Prep
   * session (AC-C21, R15, R17). Prep vouches that the version was served; a retry with the same
   * client report ID is ignored.
   */
  reportProblem(
    actor: Actor,
    report: { reporter: { brand: string; accountId: string; childId: string | null }; servedIn: string; questionId: string; version: number; clientReportId: string; reason: string },
  ): Promise<{ reportId: string }>;
}

export function contentCatalogue(content: ContentApplication): ContentCatalogue {
  return {
    resolveScope: (brandId, scope, preference) => content.resolveScope(brandId, scope, preference),
    sessionBundle: (brandId, sourceDocumentId, factIds, constraints = {}) => content.catalogue.sessionBundle(brandId, sourceDocumentId, factIds, constraints),
    // Lineage is not brand-specific (fact IDs only); the brand is taken for a uniform caller context (R15).
    lineage: (_brandId, factIds) => content.catalogue.lineage(factIds),
    reportProblem: async (actor, report) => {
      const { reportId } = await content.reportProblem({ actor, ...report });
      return { reportId };
    },
  };
}
