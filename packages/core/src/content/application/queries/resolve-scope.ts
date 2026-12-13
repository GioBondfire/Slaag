import type { AnchorPreference } from "../../domain/facts/anchor-preference.js";
import type { Scope } from "../../domain/facts/value-objects/index.js";
import { type ScopePart, type ScopeResolution, scopeResolution, unavailable } from "../../domain/catalogue/scope-resolution.js";
import type { Deps } from "../deps.js";

function partsOf(scope: Scope): { part: ScopePart; scope: Scope }[] {
  return scope.kind === "index_nodes"
    ? scope.nodeIds.map((nodeId) => ({ part: { kind: "index_node", nodeId }, scope: { ...scope, nodeIds: [nodeId] } }))
    : scope.ranges.map((r) => ({ part: { kind: "page_range", from: r.from, to: r.to }, scope: { ...scope, ranges: [r] } }));
}

/**
 * resolveScope for the published interface (AC-C39, R2, R15): the brand's licence first, then the
 * live facts of the whole scope (overlaps combined, each fact once) and which parts have any.
 * "Textbook not supported" (R1) is not computed yet (see CONTENT-IMPLEMENTATION.md).
 */
export const resolveScope =
  (deps: Deps) =>
  async (brandId: string, scope: Scope, preference?: AnchorPreference): Promise<ScopeResolution> => {
    const parts = partsOf(scope);
    if (!(await deps.reads.brandContent.isLicensed(brandId, scope.sourceDocumentId))) return unavailable("not_licensed", parts.map((p) => p.part));
    const facts = await deps.reads.catalogue.resolveScope(brandId, scope, preference);
    const perPart = await Promise.all(
      parts.map(async (p) => ({ part: p.part, factIds: (await deps.reads.catalogue.resolveScope(brandId, p.scope, preference)).map((f) => f.factId) })),
    );
    return scopeResolution(perPart, facts);
  };
