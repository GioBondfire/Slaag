import type { LinkType } from "../../domain/facts/fact-link-set.js";
import type { EffectiveImportance } from "./effective-importance.js";

/** Published language: a live fact as Prep sees it. Never verbatim text or page images (AC-C24). */
export interface FactRef {
  factId: string;
  effectiveImportance: EffectiveImportance;
  anchorsInScope: { anchorId: string; pageNumbers: number[]; indexNodeId: string | null }[];
  /** Live links only (both facts live). */
  links: { type: LinkType; targetFactId: string; position?: number }[];
  lineage: { mergedFrom: string[]; splitFrom: string | null };
}

export interface FactLineageRef {
  factId: string;
  mergedInto: string | null;
  splitInto: string[];
}
