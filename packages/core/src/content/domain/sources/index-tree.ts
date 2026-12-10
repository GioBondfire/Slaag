import type { ActorRef } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { contentEvent } from "../events.js";
import type { Provenance } from "../ingestion/provenance.js";
import type { StandardNodeRef } from "../facts/value-objects/index.js";

export type IndexLevel = "term" | "topic" | "subtopic";

export interface IndexNode {
  id: string;
  parentId: string | null;
  level: IndexLevel;
  title: string;
  /** Printed page range in the main edition; null when the node has no own range. */
  pageRange: { from: number; to: number } | null;
  order: number;
  standardRefs: StandardNodeRef[];
}

export interface IndexTreeState {
  /** One tree per source document: the ID is the source document's ID. */
  id: string;
  sourceDocumentId: string;
  status: "none" | "proposed" | "confirmed";
  /** Increases with every confirmation or correction (placement re-runs per revision). */
  revision: number;
  nodes: IndexNode[];
  proposal: { nodes: IndexNode[]; provenance: Provenance; at: Date } | null;
  history: { revision: number; kind: "confirmed" | "corrected" | "mapped"; by: ActorRef; at: Date }[];
}

const LEVEL_DEPTH: Record<IndexLevel, number> = { term: 1, topic: 2, subtopic: 3 };

export function assertIndexNodes(nodes: IndexNode[]): void {
  const ids = new Set(nodes.map((n) => n.id));
  invariant(ids.size === nodes.length, "error.index_tree.duplicate_node");
  for (const n of nodes) {
    invariant(n.title.trim().length > 0, "error.index_tree.title_empty", { nodeId: n.id });
    if (n.pageRange) invariant(n.pageRange.from <= n.pageRange.to, "error.index_tree.page_range", { nodeId: n.id });
    if (n.parentId !== null) {
      const parent = nodes.find((p) => p.id === n.parentId);
      invariant(parent, "error.index_tree.unknown_parent", { nodeId: n.id });
      invariant(LEVEL_DEPTH[parent.level] < LEVEL_DEPTH[n.level], "error.index_tree.level_order", { nodeId: n.id });
    }
  }
  // Page ranges of sibling nodes don't overlap.
  const byParent = new Map<string | null, IndexNode[]>();
  for (const n of nodes) byParent.set(n.parentId, [...(byParent.get(n.parentId) ?? []), n]);
  for (const siblings of byParent.values()) {
    const ranged = siblings.filter((s) => s.pageRange).sort((a, b) => (a.pageRange?.from ?? 0) - (b.pageRange?.from ?? 0));
    for (let i = 1; i < ranged.length; i++) {
      const prev = ranged[i - 1]?.pageRange;
      const cur = ranged[i]?.pageRange;
      // Sharing a boundary page is allowed: a subtopic may start mid-page (split at headings).
      invariant(!prev || !cur || cur.from >= prev.to, "error.index_tree.sibling_ranges_overlap", {
        a: ranged[i - 1]?.id,
        b: ranged[i]?.id,
      });
    }
  }
}

/**
 * A source document's index tree (term > topic > subtopic with page ranges and standard mapping).
 * Proposed by AI from the table of contents; confirmed by a person before placement runs; each
 * correction re-runs placement. Not a gate for reading or extraction (AC-C2).
 */
export class IndexTree extends AggregateRoot<IndexTreeState> {
  static restore(s: IndexTreeState, r: number): IndexTree {
    return new IndexTree(s, r);
  }
  static empty(sourceDocumentId: string): IndexTree {
    return new IndexTree({ id: sourceDocumentId, sourceDocumentId, status: "none", revision: 0, nodes: [], proposal: null, history: [] }, 0);
  }

  get status() {
    return this.state.status;
  }
  get revision() {
    return this.state.revision;
  }
  get nodes(): readonly IndexNode[] {
    return this.state.nodes;
  }
  get proposal() {
    return this.state.proposal;
  }
  get isConfirmed(): boolean {
    return this.state.status === "confirmed";
  }
  node(id: string): IndexNode | undefined {
    return this.state.nodes.find((n) => n.id === id);
  }

  /** Stores the AI proposal. Before confirmation it also becomes the working tree. */
  recordProposal(nodes: IndexNode[], provenance: Provenance, at: Date): void {
    assertIndexNodes(nodes);
    this.state.proposal = { nodes, provenance, at };
    if (this.state.status !== "confirmed") {
      this.state.nodes = nodes;
      this.state.status = "proposed";
    }
    this.raise(contentEvent("IndexProposalRecorded", at, { sourceDocumentId: this.state.sourceDocumentId, indexTreeId: this.id }));
  }

  /** A person confirms the tree (possibly corrected while confirming); emits IndexTreeConfirmed. */
  confirm(nodes: IndexNode[], by: ActorRef, at: Date): void {
    invariant(this.state.status !== "confirmed", "error.index_tree.already_confirmed");
    invariant(nodes.length > 0, "error.index_tree.empty");
    assertIndexNodes(nodes);
    this.state.nodes = nodes;
    this.state.status = "confirmed";
    this.state.revision++;
    this.state.history.push({ revision: this.state.revision, kind: "confirmed", by, at });
    this.raise(contentEvent("IndexTreeConfirmed", at, { sourceDocumentId: this.state.sourceDocumentId, indexTreeId: this.id, revision: this.state.revision }));
  }

  /** Changes nodes or ranges later; emits IndexTreeCorrected (placement re-runs). */
  correct(nodes: IndexNode[], by: ActorRef, at: Date): void {
    invariant(this.state.status === "confirmed", "error.index_tree.not_confirmed");
    assertIndexNodes(nodes);
    this.state.nodes = nodes;
    this.state.revision++;
    this.state.history.push({ revision: this.state.revision, kind: "corrected", by, at });
    this.raise(contentEvent("IndexTreeCorrected", at, { sourceDocumentId: this.state.sourceDocumentId, indexTreeId: this.id, revision: this.state.revision }));
  }

  /** Maps index nodes to standard nodes; anchors inherit the references unless overridden. */
  mapToStandard(mapping: Record<string, StandardNodeRef[]>, by: ActorRef, at: Date): void {
    for (const [nodeId, refs] of Object.entries(mapping)) {
      const node = this.node(nodeId);
      invariant(node, "error.index_tree.unknown_node", { nodeId });
      node.standardRefs = refs;
    }
    this.state.history.push({ revision: this.state.revision, kind: "mapped", by, at });
    if (this.isConfirmed) {
      // Standard references flow to anchors through placement, so a mapping change re-runs it.
      this.state.revision++;
      this.raise(contentEvent("IndexTreeCorrected", at, { sourceDocumentId: this.state.sourceDocumentId, indexTreeId: this.id, revision: this.state.revision }));
    }
  }

  /** Leaf-most nodes whose range contains the page, in reading order. */
  nodesForPage(pageNumber: number): IndexNode[] {
    const containing = this.state.nodes.filter((n) => n.pageRange && n.pageRange.from <= pageNumber && pageNumber <= n.pageRange.to);
    const deepest = containing.filter((n) => !containing.some((c) => c.parentId === n.id));
    return deepest.sort((a, b) => (a.pageRange?.from ?? 0) - (b.pageRange?.from ?? 0) || a.order - b.order);
  }

  /** Every descendant of the given nodes, the nodes included. */
  subtreeIds(nodeIds: readonly string[]): Set<string> {
    const out = new Set(nodeIds);
    let grew = true;
    while (grew) {
      grew = false;
      for (const n of this.state.nodes) {
        if (n.parentId && out.has(n.parentId) && !out.has(n.id)) {
          out.add(n.id);
          grew = true;
        }
      }
    }
    return out;
  }
}
