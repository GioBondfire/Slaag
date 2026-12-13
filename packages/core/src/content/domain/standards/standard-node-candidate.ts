import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import type { StandardNodeText } from "./standard-node.js";

export interface StandardNodeCandidateState {
  id: string;
  standardId: string;
  sourceDocumentId: string;
  language: string;
  level: number;
  /** Parent within the same extraction (another candidate), if any. */
  parentCandidateId: string | null;
  order: number;
  text: StandardNodeText;
  /** For a later language: the existing node the AI proposes this candidate matches. */
  proposedMatchNodeId: string | null;
  status: "proposed" | "confirmed" | "rejected";
  /** The node it created or was matched to, once confirmed. */
  resultingNodeId: string | null;
}

/** Standard extraction output, confirmed by a curator against the document (AC-C32). */
export class StandardNodeCandidate extends AggregateRoot<StandardNodeCandidateState> {
  static restore(s: StandardNodeCandidateState, r: number): StandardNodeCandidate {
    return new StandardNodeCandidate(s, r);
  }
  static propose(id: string, s: Omit<StandardNodeCandidateState, "id" | "status" | "resultingNodeId">): StandardNodeCandidate {
    return new StandardNodeCandidate({ id, ...s, status: "proposed", resultingNodeId: null }, 0);
  }
  get status() {
    return this.state.status;
  }
  get level() {
    return this.state.level;
  }
  get language() {
    return this.state.language;
  }
  get text() {
    return this.state.text;
  }
  get parentCandidateId() {
    return this.state.parentCandidateId;
  }
  get order() {
    return this.state.order;
  }
  get proposedMatchNodeId() {
    return this.state.proposedMatchNodeId;
  }
  get resultingNodeId() {
    return this.state.resultingNodeId;
  }
  confirm(resultingNodeId: string, correctedText?: StandardNodeText): void {
    invariant(this.state.status === "proposed", "error.standard_candidate.resolved");
    if (correctedText) this.state.text = correctedText;
    this.state.status = "confirmed";
    this.state.resultingNodeId = resultingNodeId;
  }
  reject(): void {
    invariant(this.state.status === "proposed", "error.standard_candidate.resolved");
    this.state.status = "rejected";
  }
}
