import type { ActorRef } from "../../../shared/kernel/actor.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { VersionedAggregate } from "../review/versioned-aggregate.js";
import { VersionedItem, type VersionedItemState } from "../review/versioned-item.js";

/** Link types describe knowledge, not layout. There is no "duplicates" link (AC-C27). */
export const LINK_TYPES = ["elaborates", "part_of", "related"] as const;
export type LinkType = (typeof LINK_TYPES)[number];

export interface FactLink {
  type: LinkType;
  targetFactId: string;
  /** Position within the whole for "part of" (steps of a process, items of a list). */
  position?: number;
}

export interface FactLinkSetState {
  /** One link set per fact: the ID is the fact's ID. */
  id: string;
  item: VersionedItemState<FactLink[]>;
}

export function assertLinks(factId: string, links: FactLink[]): void {
  const seen = new Set<string>();
  for (const l of links) {
    invariant(LINK_TYPES.includes(l.type), "error.links.type", { type: l.type });
    invariant(l.targetFactId !== factId, "error.links.self_link", { factId });
    if (l.type === "part_of") invariant(Number.isInteger(l.position) && (l.position ?? 0) >= 1, "error.links.part_of_position");
    const key = `${l.type}:${l.targetFactId}`;
    invariant(!seen.has(key), "error.links.duplicate", { key });
    seen.add(key);
  }
}

/** Link types whose chains must not loop (R23): a fact can't elaborate on, or be part of, itself. */
export const ACYCLIC_LINK_TYPES: readonly LinkType[] = ["elaborates", "part_of"];

/**
 * Refuses a link set that would close a loop of "elaborates" or "part of" links (R23). `linksOf`
 * gives the other facts' links (live and draft); facts not in it have none.
 */
export function assertNoLinkLoop(factId: string, links: FactLink[], linksOf: ReadonlyMap<string, FactLink[]>): void {
  for (const type of ACYCLIC_LINK_TYPES) {
    const stack = links.filter((l) => l.type === type).map((l) => l.targetFactId);
    const seen = new Set<string>();
    while (stack.length > 0) {
      const id = stack.pop() as string;
      invariant(id !== factId, "error.links.loop", { factId, type });
      if (seen.has(id)) continue;
      seen.add(id);
      for (const l of linksOf.get(id) ?? []) if (l.type === type) stack.push(l.targetFactId);
    }
  }
}

/** FactLinkSet = VersionedItem<FactLink[]>, one per FactId; lightly reviewed as one item. */
export class FactLinkSet extends VersionedAggregate<FactLink[], FactLinkSetState> {
  readonly itemKind = "link_set" as const;

  static restore(state: FactLinkSetState, revision: number): FactLinkSet {
    return new FactLinkSet(state, revision);
  }

  static createApproved(factId: string, links: FactLink[], by: ActorRef, at: Date, approval: "curator" | "ai_review" | "derived" = "curator"): FactLinkSet {
    assertLinks(factId, links);
    const s = new FactLinkSet({ id: factId, item: VersionedItem.empty() }, 0);
    const n = s.item.propose(links, by, at);
    s.approve(n, by, at, { approval });
    return s;
  }

  get factId(): string {
    return this.state.id;
  }

  get liveLinks(): FactLink[] {
    return this.liveContent ?? [];
  }

  /**
   * Lineage re-pointing: replaces targets that point at retired facts, as a derived,
   * auto-approved version (the curator already decided the merge or split).
   */
  repointDerived(links: FactLink[], by: ActorRef, at: Date): void {
    const n = this.item.openDraft ? undefined : this.item.propose(links, by, at);
    if (n === undefined) {
      // An open draft exists: re-point inside the draft, it will be reviewed anyway.
      const draft = this.item.openDraft;
      if (draft) draft.content = links;
      return;
    }
    this.approve(n, by, at, { approval: "derived" });
  }

  protected validate(content: FactLink[]): void {
    assertLinks(this.state.id, content);
  }
}
