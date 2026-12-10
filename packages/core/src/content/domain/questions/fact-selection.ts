/**
 * Which approved facts a generation run uses, across any source documents (AC-C12).
 * Facts still in Gate 1 are skipped and picked up by a later run.
 */
export type FactSelection =
  | { kind: "ready_for_questions"; sourceDocumentIds: string[] }
  | { kind: "approved_since"; since: Date | "last_run"; sourceDocumentIds: string[] }
  | {
      kind: "by_structure";
      sourceDocumentIds: string[];
      indexNodeIds?: string[];
      pageRanges?: { sourceDocumentId: string; from: number; to: number }[];
    }
  | { kind: "hand_picked"; factIds: string[]; sourceDocumentIds?: string[] };
