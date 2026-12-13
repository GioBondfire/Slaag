import type { InMemoryTables } from "../../../../shared/adapters/fakes/in-memory-tables.js";
import type { CatalogueAnchorRow, CatalogueFactRow, CatalogueProjection, CatalogueQuestionRow } from "../../../application/ports/catalogue-projection.js";

/** The live catalogue projection as three in-memory tables (rolled back with the unit of work). */
export class InMemoryCatalogueProjection implements CatalogueProjection {
  constructor(private readonly t: InMemoryTables) {}

  private table<R>(name: string) {
    return this.t.table<R>(`catalogue_${name}`);
  }
  get facts(): CatalogueFactRow[] {
    return [...this.table<CatalogueFactRow>("facts").values()].map((r) => r.state);
  }
  get anchors(): CatalogueAnchorRow[] {
    return [...this.table<CatalogueAnchorRow>("anchors").values()].map((r) => r.state);
  }
  get questions(): CatalogueQuestionRow[] {
    return [...this.table<CatalogueQuestionRow>("questions").values()].map((r) => r.state);
  }

  async upsertFact(row: CatalogueFactRow): Promise<void> {
    this.table<CatalogueFactRow>("facts").set(row.factId, { revision: 0, state: structuredClone(row) });
  }
  async upsertAnchor(row: CatalogueAnchorRow): Promise<void> {
    this.table<CatalogueAnchorRow>("anchors").set(row.anchorId, { revision: 0, state: structuredClone(row) });
  }
  async upsertQuestion(row: CatalogueQuestionRow): Promise<void> {
    this.table<CatalogueQuestionRow>("questions").set(row.questionId, { revision: 0, state: structuredClone(row) });
  }
  async findFact(id: string) {
    return structuredClone(this.table<CatalogueFactRow>("facts").get(id)?.state);
  }
  async findAnchor(id: string) {
    return structuredClone(this.table<CatalogueAnchorRow>("anchors").get(id)?.state);
  }
  async clear(sourceDocumentIds?: readonly string[]): Promise<void> {
    const anchors = this.table<CatalogueAnchorRow>("anchors");
    const questions = this.table<CatalogueQuestionRow>("questions");
    const facts = this.table<CatalogueFactRow>("facts");
    if (!sourceDocumentIds) {
      anchors.clear();
      questions.clear();
      facts.clear();
      return;
    }
    const factIds = new Set<string>();
    for (const [id, row] of anchors) {
      if (sourceDocumentIds.includes(row.state.sourceDocumentId)) {
        factIds.add(row.state.factId);
        anchors.delete(id);
      }
    }
    for (const [id, row] of questions) if (sourceDocumentIds.includes(row.state.sourceDocumentId)) questions.delete(id);
    for (const id of factIds) facts.delete(id);
  }
}
