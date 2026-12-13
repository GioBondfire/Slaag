import { contentSchema as c } from "@slaag/db";
import { inArray } from "@slaag/db/orm";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { CatalogueAnchorRow, CatalogueFactRow, CatalogueProjection } from "../../../application/ports/catalogue-projection.js";
import { eq } from "./support.js";

/** The live catalogue projection in content.catalogue_* (upserts in the caller's transaction). */
export function drizzleCatalogueProjection(db: Db): CatalogueProjection {
  return {
    async upsertFact(row) {
      await db.insert(c.catalogueFacts).values(row).onConflictDoUpdate({ target: c.catalogueFacts.factId, set: row });
    },
    async upsertAnchor(row) {
      await db.insert(c.catalogueAnchors).values(row).onConflictDoUpdate({ target: c.catalogueAnchors.anchorId, set: row });
    },
    async upsertQuestion(row) {
      await db.insert(c.catalogueQuestions).values(row).onConflictDoUpdate({ target: c.catalogueQuestions.questionId, set: row });
    },
    async findFact(id) {
      const [r] = await db.select().from(c.catalogueFacts).where(eq(c.catalogueFacts.factId, id));
      return r ? (r as unknown as CatalogueFactRow) : undefined;
    },
    async findAnchor(id) {
      const [r] = await db.select().from(c.catalogueAnchors).where(eq(c.catalogueAnchors.anchorId, id));
      return r ? (r as unknown as CatalogueAnchorRow) : undefined;
    },
    async clear(sourceDocumentIds) {
      if (!sourceDocumentIds) {
        await db.delete(c.catalogueAnchors);
        await db.delete(c.catalogueQuestions);
        await db.delete(c.catalogueFacts);
        return;
      }
      if (sourceDocumentIds.length === 0) return;
      const ids = [...sourceDocumentIds];
      const anchors = await db.delete(c.catalogueAnchors).where(inArray(c.catalogueAnchors.sourceDocumentId, ids)).returning({ factId: c.catalogueAnchors.factId });
      await db.delete(c.catalogueQuestions).where(inArray(c.catalogueQuestions.sourceDocumentId, ids));
      const factIds = [...new Set(anchors.map((a) => a.factId))];
      if (factIds.length > 0) await db.delete(c.catalogueFacts).where(inArray(c.catalogueFacts.factId, factIds));
    },
  };
}

