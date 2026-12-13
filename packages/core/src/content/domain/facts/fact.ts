import type { ActorRef } from "../../../shared/kernel/actor.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { contentEvent } from "../events.js";
import type { EditImpact } from "../review/edit-impact.js";
import type { ApprovalKind } from "../review/version.js";
import { VersionedAggregate } from "../review/versioned-aggregate.js";
import { VersionedItem, type VersionedItemState } from "../review/versioned-item.js";
import { assertFactCore, type FactCore } from "./fact-core.js";

export interface FactLineage {
  mergedFrom: string[];
  splitFrom: string | null;
  mergedInto: string | null;
  splitInto: string[];
}

export interface FactState {
  id: string;
  /** Language of the fact's sources; every anchor shares it. */
  language: string;
  subject: string;
  item: VersionedItemState<FactCore>;
  lineage: FactLineage;
  createdAt: Date;
}

const emptyLineage = (): FactLineage => ({ mergedFrom: [], splitFrom: null, mergedInto: null, splitInto: [] });

/**
 * Fact = VersionedItem<FactCore> + lineage. Stable FactId across versions and re-anchoring.
 * Created only by approving a candidate, a merge or a split; merge and split create new
 * IDs and retire the old ones.
 */
export class Fact extends VersionedAggregate<FactCore, FactState> {
  readonly itemKind = "fact_core" as const;

  static restore(state: FactState, revision: number): Fact {
    return new Fact(state, revision);
  }

  private static createApproved(
    id: string,
    core: FactCore,
    meta: { language: string; subject: string },
    lineage: FactLineage,
    by: ActorRef,
    at: Date,
    approval: ApprovalKind,
    editImpact?: EditImpact,
  ): Fact {
    assertFactCore(core);
    const fact = new Fact({ id, ...meta, item: VersionedItem.empty(), lineage, createdAt: at }, 0);
    const n = fact.item.propose(core, by, at);
    fact.approve(n, by, at, { approval, ...(editImpact ? { editImpact } : {}) });
    return fact;
  }

  /** Gate 1: approving a candidate as a new fact mints the FactId (AC-C10). */
  static fromCandidate(
    id: string,
    core: FactCore,
    meta: { language: string; subject: string },
    by: ActorRef,
    at: Date,
    approval: ApprovalKind = "curator",
  ): Fact {
    return Fact.createApproved(id, core, meta, emptyLineage(), by, at, approval);
  }

  /** A merge creates a new fact recording where it came from. */
  static fromMerge(id: string, core: FactCore, from: Fact[], by: ActorRef, at: Date, editImpact: EditImpact): Fact {
    invariant(from.length >= 2, "error.merge.needs_two_facts");
    const [first] = from;
    invariant(first, "error.merge.needs_two_facts");
    invariant(
      from.every((f) => f.language === first.language),
      "error.merge.languages_differ",
    );
    for (const f of from) f.assertCanBeReplaced();
    return Fact.createApproved(
      id,
      core,
      { language: first.language, subject: first.subject },
      { ...emptyLineage(), mergedFrom: from.map((f) => f.id) },
      by,
      at,
      "curator",
      editImpact,
    );
  }

  /** A split creates new facts recording the fact they came from. */
  static fromSplit(id: string, core: FactCore, from: Fact, by: ActorRef, at: Date, editImpact: EditImpact): Fact {
    from.assertCanBeReplaced();
    return Fact.createApproved(
      id,
      core,
      { language: from.language, subject: from.subject },
      { ...emptyLineage(), splitFrom: from.id },
      by,
      at,
      "curator",
      editImpact,
    );
  }

  get language(): string {
    return this.state.language;
  }
  get subject(): string {
    return this.state.subject;
  }
  get lineage(): Readonly<FactLineage> {
    return this.state.lineage;
  }
  get core(): FactCore | undefined {
    return this.liveContent;
  }

  private assertCanBeReplaced(): void {
    invariant(!this.item.isRetired, "error.fact.retired", { factId: this.id });
    invariant(this.item.liveVersion, "error.fact.not_approved", { factId: this.id });
  }

  /** Marks this fact retired by a merge into `into` (mergedInto lineage). */
  retireMergedInto(into: string, by: ActorRef, at: Date): void {
    this.state.lineage.mergedInto = into;
    this.retire(by, at, `merged_into:${into}`);
  }

  /** Marks this fact retired by a split into `into` (splitInto lineage). */
  retireSplitInto(into: string[], by: ActorRef, at: Date): void {
    this.state.lineage.splitInto = into;
    this.retire(by, at, `split_into:${into.join(",")}`);
  }

  static mergedEvent(from: string[], into: string, editImpact: EditImpact, at: Date) {
    return contentEvent("FactsMerged", at, { from, into, editImpact });
  }

  static splitEvent(from: string, into: string[], editImpact: EditImpact, at: Date) {
    return contentEvent("FactSplit", at, { from, into, editImpact });
  }

  protected validate(content: FactCore): void {
    assertFactCore(content);
  }
}
