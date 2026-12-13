import type { FactCore } from "../facts/fact-core.js";

/** What reconciliation proposes for a candidate; a curator (or confident AI review) confirms at Gate 1. */
export type ReconciliationProposal =
  | { kind: "new_fact"; reasoning?: string }
  | { kind: "reanchor"; anchorId: string; factId: string; coreChange?: FactCore; reasoning?: string }
  | { kind: "additional_anchor"; factId: string; coreChange?: FactCore; reasoning?: string };
