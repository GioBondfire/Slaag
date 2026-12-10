import type { ActorRef } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { contentEvent } from "../events.js";

export interface BrandContentLicenceState {
  /** `${brandId}:${sourceDocumentId}` */
  id: string;
  brandId: string;
  sourceDocumentId: string;
  active: boolean;
  changedBy: ActorRef;
  changedAt: Date;
}

/** Which sources (textbooks, standards) a brand offers; licences may overlap (AC-C33). */
export class BrandContentLicence extends AggregateRoot<BrandContentLicenceState> {
  static restore(s: BrandContentLicenceState, r: number): BrandContentLicence {
    return new BrandContentLicence(s, r);
  }
  static licenceId(brandId: string, sourceDocumentId: string): string {
    return `${brandId}:${sourceDocumentId}`;
  }
  static create(brandId: string, sourceDocumentId: string, by: ActorRef, at: Date): BrandContentLicence {
    return new BrandContentLicence(
      { id: BrandContentLicence.licenceId(brandId, sourceDocumentId), brandId, sourceDocumentId, active: false, changedBy: by, changedAt: at },
      0,
    );
  }
  get active() {
    return this.state.active;
  }
  grant(by: ActorRef, at: Date): void {
    if (this.state.active) return;
    this.state.active = true;
    this.state.changedBy = by;
    this.state.changedAt = at;
    this.raise(contentEvent("BrandContentLicenceChanged", at, { brandId: this.state.brandId, sourceDocumentId: this.state.sourceDocumentId, change: "granted" }));
  }
  revoke(by: ActorRef, at: Date): void {
    if (!this.state.active) return;
    this.state.active = false;
    this.state.changedBy = by;
    this.state.changedAt = at;
    this.raise(contentEvent("BrandContentLicenceChanged", at, { brandId: this.state.brandId, sourceDocumentId: this.state.sourceDocumentId, change: "revoked" }));
  }
}
