import type { ActorRef } from "../../../shared/kernel/actor.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { VersionedAggregate } from "../review/versioned-aggregate.js";
import { VersionedItem, type VersionedItemState } from "../review/versioned-item.js";
import { assertImportance, type Importance } from "./importance.js";
import { POSITION_TYPES, type PageRegion, type PositionType, type StandardNodeRef } from "./value-objects/index.js";

/** Where a fact appears in one source, with its own verbatim text and importance (AC-C29). */
export interface AnchorContent {
  sourceDocumentId: string;
  /** One page version, or two consecutive ones when the region continues onto the next page. */
  pageVersionIds: string[];
  /** Printed page numbers of those page versions (for page-range scopes and "study pages 12–14"). */
  pageNumbers: number[];
  /** Curator-only edition label; null = main edition. */
  editionLabel: string | null;
  section: string | null;
  region: PageRegion;
  verbatim: string;
  /** Index node from placement; null until placed. */
  indexNodeId: string | null;
  standardRefs: StandardNodeRef[];
  /** True when a curator set the standard references instead of inheriting them from the node. */
  standardOverride: boolean;
  positionType: PositionType;
  importance: Importance;
}

export interface SourceAnchorState {
  id: string;
  factId: string;
  sourceDocumentId: string;
  item: VersionedItemState<AnchorContent>;
}

export function assertAnchorContent(c: AnchorContent): void {
  invariant(c.verbatim.trim().length > 0, "error.anchor.verbatim_empty");
  invariant(c.pageVersionIds.length >= 1 && c.pageVersionIds.length <= 2, "error.anchor.page_count", {
    pages: c.pageVersionIds.length,
  });
  invariant(c.pageNumbers.length === 0 || c.pageNumbers.length === c.pageVersionIds.length, "error.anchor.page_numbers");
  if (c.pageNumbers.length === 2) {
    invariant(c.pageNumbers[1] === (c.pageNumbers[0] ?? 0) + 1, "error.anchor.pages_not_consecutive", { pages: c.pageNumbers });
  }
  invariant(POSITION_TYPES.includes(c.positionType), "error.anchor.position_type");
  assertImportance(c.importance);
}

/**
 * SourceAnchor = VersionedItem<AnchorContent>, its own aggregate referencing one FactId.
 * Stable AnchorId across page versions. Re-anchoring, placement, importance or region edits
 * create new versions; placement versions are auto-approved. Belongs to exactly one fact at a time.
 */
export class SourceAnchor extends VersionedAggregate<AnchorContent, SourceAnchorState> {
  readonly itemKind = "anchor" as const;

  static restore(state: SourceAnchorState, revision: number): SourceAnchor {
    return new SourceAnchor(state, revision);
  }

  /** A new anchor with a first version that is approved immediately (Gate 1 approval of its candidate). */
  static createApproved(
    id: string,
    factId: string,
    content: AnchorContent,
    by: ActorRef,
    at: Date,
    approval: "curator" | "ai_review" | "derived" = "curator",
  ): SourceAnchor {
    const a = SourceAnchor.createDraft(id, factId, content, by, at);
    a.approve(1, by, at, { approval });
    return a;
  }

  /** A new anchor awaiting light review (an additional anchor on an existing fact). */
  static createDraft(id: string, factId: string, content: AnchorContent, by: ActorRef, at: Date): SourceAnchor {
    assertAnchorContent(content);
    const a = new SourceAnchor({ id, factId, sourceDocumentId: content.sourceDocumentId, item: VersionedItem.empty() }, 0);
    a.item.propose(content, by, at);
    return a;
  }

  get factId(): string {
    return this.state.factId;
  }
  get sourceDocumentId(): string {
    return this.state.sourceDocumentId;
  }

  /** The content the next edit starts from: the open draft, else the live version. */
  get currentContent(): AnchorContent {
    const c = this.item.openDraft?.content ?? this.item.liveVersion?.content;
    invariant(c, "error.anchor.no_content", { anchorId: this.id });
    return c;
  }

  /**
   * Re-anchoring: moves this anchor to a new page version (or corrects region / verbatim),
   * keeping its AnchorId and FactId. Opens a draft for light review.
   */
  reanchor(change: Pick<AnchorContent, "pageVersionIds" | "pageNumbers" | "region" | "verbatim"> & Partial<AnchorContent>, by: ActorRef, at: Date): number {
    invariant(change.sourceDocumentId === undefined || change.sourceDocumentId === this.sourceDocumentId, "error.anchor.source_fixed");
    return this.propose({ ...this.currentContent, ...change, indexNodeId: change.indexNodeId ?? null }, by, at);
  }

  /**
   * Placement from a confirmed index tree. Fills the open draft if there is one; otherwise creates
   * a new, auto-approved version (derived from a confirmed decision). No-op if nothing changes.
   */
  place(indexNodeId: string, nodeStandardRefs: StandardNodeRef[], by: ActorRef, at: Date): void {
    const draft = this.item.openDraft;
    const base = draft?.content ?? this.item.liveVersion?.content;
    invariant(base, "error.anchor.no_content");
    const standardRefs = base.standardOverride ? base.standardRefs : nodeStandardRefs;
    if (base.indexNodeId === indexNodeId && sameRefs(base.standardRefs, standardRefs)) return;
    const placed = { ...base, indexNodeId, standardRefs };
    if (draft) {
      draft.content = placed;
      return;
    }
    const n = this.item.propose(placed, by, at);
    this.approve(n, by, at, { approval: "derived" });
  }

  /** Lineage: a merge or split moves the anchor to a new fact; the anchor keeps its ID. */
  moveToFact(factId: string): void {
    this.state.factId = factId;
  }

  protected validate(content: AnchorContent): void {
    assertAnchorContent(content);
    invariant(content.sourceDocumentId === this.state.sourceDocumentId, "error.anchor.source_fixed");
  }
}

function sameRefs(a: StandardNodeRef[], b: StandardNodeRef[]): boolean {
  return a.length === b.length && a.every((r, i) => r.standardId === b[i]?.standardId && r.nodeId === b[i]?.nodeId);
}
