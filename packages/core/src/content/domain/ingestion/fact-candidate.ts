import type { ActorRef } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { contentEvent } from "../events.js";
import { type AnchorContent, assertAnchorContent } from "../facts/source-anchor.js";
import { assertFactCore, type FactCore } from "../facts/fact-core.js";
import type { LinkType } from "../facts/fact-link-set.js";
import type { ReconciliationProposal } from "./reconciliation-proposal.js";

/** A proposed link: to another candidate from the same extraction, or to an existing fact. */
export interface CandidateLink {
  type: LinkType;
  target: { kind: "candidate" | "fact"; id: string };
  position?: number;
}

export type CandidateOutcome = "approved_as_new_fact" | "match_accepted" | "combined" | "rejected";

export interface FactCandidateState {
  id: string;
  sourceDocumentId: string;
  pageVersionId: string;
  language: string;
  subject: string;
  core: FactCore;
  /** The anchor as proposed (indexNodeId null until placement). */
  anchor: AnchorContent;
  links: CandidateLink[];
  proposal: ReconciliationProposal | null;
  /** Where it waits: matching, Gate 1 (curator queue) or the independent AI check. */
  review: "awaiting_match" | "ai_review" | "curator_queue";
  doubts: string[];
  status: "proposed" | CandidateOutcome;
  resolution: { outcome: CandidateOutcome; by: ActorRef; at: Date; factId?: string; anchorId?: string; combinedInto?: string; reason?: string } | null;
  /** Earlier contents replaced by edits or "herskep met terugvoer", with the feedback (AC-C37). */
  history: { core: FactCore; anchor: AnchorContent; at: Date; by: ActorRef; feedback?: string }[];
}

/**
 * Extraction output awaiting Gate 1; has no FactId. Resolved exactly once: approved as a new
 * fact, match accepted, combined with other candidates, or rejected.
 */
export class FactCandidate extends AggregateRoot<FactCandidateState> {
  static restore(s: FactCandidateState, r: number): FactCandidate {
    return new FactCandidate(s, r);
  }
  static extract(
    id: string,
    s: Pick<FactCandidateState, "sourceDocumentId" | "pageVersionId" | "language" | "subject" | "core" | "anchor" | "links">,
  ): FactCandidate {
    assertFactCore(s.core);
    assertAnchorContent(s.anchor);
    return new FactCandidate({ id, ...s, proposal: null, review: "awaiting_match", doubts: [], status: "proposed", resolution: null, history: [] }, 0);
  }

  get status() {
    return this.state.status;
  }
  get isResolved(): boolean {
    return this.state.status !== "proposed";
  }
  get core(): FactCore {
    return this.state.core;
  }
  get anchor(): AnchorContent {
    return this.state.anchor;
  }
  get links(): readonly CandidateLink[] {
    return this.state.links;
  }
  get proposal() {
    return this.state.proposal;
  }
  get review() {
    return this.state.review;
  }
  get sourceDocumentId() {
    return this.state.sourceDocumentId;
  }
  get pageVersionId() {
    return this.state.pageVersionId;
  }
  get language() {
    return this.state.language;
  }
  get subject() {
    return this.state.subject;
  }
  get resolution() {
    return this.state.resolution;
  }

  private assertOpen(): void {
    invariant(!this.isResolved, "error.candidate.already_resolved", { candidateId: this.id, status: this.state.status });
  }

  /** The match judgement's proposal; the candidate then enters review (Gate 1 or the AI check). */
  recordProposal(proposal: ReconciliationProposal, route: "ai_review" | "curator_queue"): void {
    this.assertOpen();
    this.state.proposal = proposal;
    this.state.review = route;
  }

  routeTo(route: "ai_review" | "curator_queue", doubts: string[] = []): void {
    this.assertOpen();
    this.state.review = route;
    this.state.doubts = doubts;
  }

  /** Edits before deciding: statement, paraphrases, anchor details, importance or links. */
  edit(change: { core?: FactCore; anchor?: Partial<AnchorContent>; links?: CandidateLink[] }, by: ActorRef, at: Date, feedback?: string): void {
    this.assertOpen();
    const core = change.core ?? this.state.core;
    const anchor = { ...this.state.anchor, ...change.anchor };
    assertFactCore(core);
    assertAnchorContent(anchor);
    this.state.history.push({ core: this.state.core, anchor: this.state.anchor, at, by, ...(feedback ? { feedback } : {}) });
    this.state.core = core;
    this.state.anchor = anchor;
    if (change.links) this.state.links = change.links;
  }

  /** Placement before approval fills in the proposed anchor's index node. */
  place(indexNodeId: string, standardRefs: AnchorContent["standardRefs"]): void {
    if (this.isResolved) return;
    this.state.anchor = {
      ...this.state.anchor,
      indexNodeId,
      standardRefs: this.state.anchor.standardOverride ? this.state.anchor.standardRefs : standardRefs,
    };
  }

  resolve(outcome: CandidateOutcome, by: ActorRef, at: Date, refs: { factId?: string; anchorId?: string; combinedInto?: string; reason?: string } = {}): void {
    this.assertOpen();
    this.state.status = outcome;
    this.state.resolution = { outcome, by, at, ...refs };
    this.raise(
      contentEvent("FactCandidateResolved", at, {
        candidateId: this.id,
        outcome,
        ...(refs.factId ? { factId: refs.factId } : {}),
        ...(refs.anchorId ? { anchorId: refs.anchorId } : {}),
      }),
    );
  }
}
