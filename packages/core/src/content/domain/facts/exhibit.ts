import type { ActorRef } from "../../../shared/kernel/actor.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { contentEvent } from "../events.js";
import type { ApprovalKind, Version } from "../review/version.js";
import { VersionedAggregate } from "../review/versioned-aggregate.js";
import { VersionedItem, type VersionedItemState } from "../review/versioned-item.js";
import { EXHIBIT_TYPES, type ExhibitType, type PageRegion } from "./value-objects/index.js";

/** An uploaded open alternative (Slaag's own version of a closed-source exhibit). */
export interface ExhibitAlternative {
  mediaRef: string;
  description: string;
}

export interface ExhibitState {
  id: string;
  sourceDocumentId: string;
  pageVersionId: string;
  region: PageRegion;
  type: ExhibitType;
  caption: string;
  /** The crop stored in media storage (staff-only when the source is closed). */
  mediaRef: string;
  linkedFactIds: string[];
  /** The open alternative, versioned and reviewed. */
  item: VersionedItemState<ExhibitAlternative>;
}

/**
 * A diagram, table, graph or photo cropped from a page, linked to the facts it illustrates;
 * not a fact. Learner-visible only if its source is open or it has an approved open alternative.
 */
export class Exhibit extends VersionedAggregate<ExhibitAlternative, ExhibitState> {
  readonly itemKind = "exhibit_alternative" as const;

  static restore(state: ExhibitState, revision: number): Exhibit {
    return new Exhibit(state, revision);
  }

  static record(
    id: string,
    s: Omit<ExhibitState, "id" | "item" | "linkedFactIds"> & { linkedFactIds?: string[] },
  ): Exhibit {
    invariant(EXHIBIT_TYPES.includes(s.type), "error.exhibit.type", { type: s.type });
    return new Exhibit({ id, linkedFactIds: [], ...s, item: VersionedItem.empty() }, 0);
  }

  get sourceDocumentId(): string {
    return this.state.sourceDocumentId;
  }
  get linkedFactIds(): readonly string[] {
    return this.state.linkedFactIds;
  }
  get mediaRef(): string {
    return this.state.mediaRef;
  }
  get type(): ExhibitType {
    return this.state.type;
  }

  edit(change: { type?: ExhibitType; caption?: string; linkedFactIds?: string[] }, at: Date): void {
    if (change.type !== undefined) {
      invariant(EXHIBIT_TYPES.includes(change.type), "error.exhibit.type", { type: change.type });
      this.state.type = change.type;
    }
    if (change.caption !== undefined) this.state.caption = change.caption;
    if (change.linkedFactIds !== undefined) this.state.linkedFactIds = [...new Set(change.linkedFactIds)];
    this.raise(contentEvent("ExhibitChanged", at, { exhibitId: this.id }));
  }

  linkFacts(factIds: string[], at: Date): void {
    this.edit({ linkedFactIds: [...this.state.linkedFactIds, ...factIds] }, at);
  }

  /** What learners may see: the original crop if the source is open, else the live open alternative. */
  learnerMediaRef(sourceOpen: boolean): string | null {
    if (this.item.isRetired) return null;
    if (sourceOpen) return this.state.mediaRef;
    return this.liveContent?.mediaRef ?? null;
  }

  /** Every media object of this exhibit: the crop and each alternative's upload. */
  get allMediaRefs(): string[] {
    return [...new Set([this.state.mediaRef, ...this.item.versions.map((v) => v.content.mediaRef)])];
  }

  override approve(
    number: number,
    by: ActorRef,
    at: Date,
    options: { approval: ApprovalKind; edits?: ExhibitAlternative },
  ): Version<ExhibitAlternative> {
    const v = super.approve(number, by, at, options);
    this.raise(contentEvent("ExhibitAlternativeApproved", at, { exhibitId: this.id, version: v.number }));
    return v;
  }

  protected validate(content: ExhibitAlternative): void {
    invariant(content.mediaRef.length > 0, "error.exhibit.alternative_media");
  }
}
