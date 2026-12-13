import type { ActorRef } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { contentEvent } from "../events.js";
import type { EditImpact } from "./edit-impact.js";
import type { HoldReason } from "./hold.js";
import type { ApprovalKind, ReviewQueueName, Version } from "./version.js";
import { type ItemKind, VersionedItem, type VersionedItemState } from "./versioned-item.js";

/**
 * An aggregate whose main content is a VersionedItem<T>. Wraps the generic operations
 * and records the Review & Versioning events (VersionApproved, ItemHeld, ItemReleased,
 * ItemRetired) that the catalogue projection reacts to.
 */
export abstract class VersionedAggregate<T, S extends { id: string; item: VersionedItemState<T> }> extends AggregateRoot<S> {
  abstract readonly itemKind: ItemKind;

  get item(): VersionedItem<T> {
    return new VersionedItem(this.state.item);
  }

  get liveContent(): T | undefined {
    return this.item.liveVersion?.content;
  }

  /** Extra payload fields for VersionApproved (e.g. a question's generation run). */
  protected approvalEventExtras(): { generationRunId?: string } {
    return {};
  }

  propose(content: T, by: ActorRef, at: Date, extra: { feedback?: string } = {}): number {
    this.validate(content);
    return this.item.propose(content, by, at, extra);
  }

  submit(number: number, by: ActorRef, at: Date, queue: ReviewQueueName = "curator_queue"): void {
    this.item.submit(number, by, at, queue);
  }

  requeue(number: number, queue: ReviewQueueName, by: ActorRef, at: Date, doubts?: string[]): void {
    this.item.requeue(number, queue, by, at, doubts);
  }

  approve(number: number, by: ActorRef, at: Date, options: { approval: ApprovalKind; edits?: T; editImpact?: EditImpact }): Version<T> {
    if (options.edits !== undefined) this.validate(options.edits);
    this.validateForApproval(options.edits ?? this.item.version(number).content);
    const v = this.item.approve(number, by, at, options);
    // Approving a new version resolves a material-edit hold (it was waiting for exactly this review).
    this.release("material_edit_awaiting_review", by, at);
    this.raise(
      contentEvent("VersionApproved", at, {
        itemKind: this.itemKind,
        itemId: this.id,
        version: v.number,
        ...(v.editImpact ? { editImpact: v.editImpact } : {}),
        ...this.approvalEventExtras(),
      }),
    );
    return v;
  }

  reject(number: number, by: ActorRef, at: Date, reason: string): void {
    this.item.reject(number, by, at, reason);
  }

  hold(reason: HoldReason, by: ActorRef, at: Date, cause?: string): void {
    if (this.item.hold(reason, by, at, cause)) {
      this.raise(contentEvent("ItemHeld", at, { itemKind: this.itemKind, itemId: this.id, reason }));
    }
  }

  release(reason: HoldReason, by: ActorRef, at: Date): void {
    if (this.item.release(reason, by, at)) {
      this.raise(contentEvent("ItemReleased", at, { itemKind: this.itemKind, itemId: this.id, reason }));
    }
  }

  retire(by: ActorRef, at: Date, reason: string): void {
    if (this.item.retire(by, at, reason)) {
      this.raise(contentEvent("ItemRetired", at, { itemKind: this.itemKind, itemId: this.id, reason }));
    }
  }

  /** Content invariants checked on every proposal. */
  protected abstract validate(content: T): void;

  /** Extra invariants checked before approval (e.g. a question needs a model answer and rubric). */
  protected validateForApproval(_content: T): void {}
}
