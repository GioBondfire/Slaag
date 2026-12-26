import type { StaffPermission, UserId } from "../../../shared/kernel/actor.js";
import { AggregateRoot } from "../../../shared/kernel/aggregate.js";
import { invariant } from "../../../shared/kernel/errors.js";
import { identityEvent } from "../contract/events.js";
import { isActiveAdministrator } from "./administrator-rule.js";

export interface UserState {
  id: UserId;
  isChild: boolean;
  /** The provider's record; null for a child or an erased User (I62). */
  signInProfileRef: string | null;
  staffPermissions: StaffPermission[];
  backOfficeActivatedAt: Date | null;
  signInsEndedAt: Date | null;
  removedAt: Date | null;
  erasedAt: Date | null;
  createdAt: Date;
}

/** A person: parent, child or staff. It lists no sign-in methods; each method points to its User (I35). */
export class User extends AggregateRoot<UserState> {
  static register(id: UserId, signInProfileRef: string, origin: { brandId: string | null; app: "web" | "android" | "backOffice" }, now: Date): User {
    const user = new User({ ...blank(id, now), isChild: false, signInProfileRef }, 0);
    user.raise(identityEvent("UserRegistered", now, { userId: id, brandId: origin.brandId, app: origin.app }));
    return user;
  }

  static createChild(id: UserId, now: Date): User {
    return new User({ ...blank(id, now), isChild: true, signInProfileRef: null }, 0);
  }

  static restore(state: UserState, revision: number): User {
    return new User(state, revision);
  }

  get isChild() {
    return this.state.isChild;
  }
  get signInProfileRef() {
    return this.state.signInProfileRef;
  }
  get staffPermissions(): readonly StaffPermission[] {
    return this.state.staffPermissions;
  }
  get isStaff() {
    return this.state.staffPermissions.length > 0;
  }
  get backOfficeActivatedAt() {
    return this.state.backOfficeActivatedAt;
  }
  get signInsEndedAt() {
    return this.state.signInsEndedAt;
  }
  get isErased() {
    return this.state.erasedAt !== null;
  }
  get isActiveAdministrator() {
    return isActiveAdministrator(this.state);
  }
  /** Whether a device may be linked for, or a code issued to, this child. */
  get canBeLinked() {
    return this.state.isChild && this.state.removedAt === null && this.state.erasedAt === null;
  }

  /** Hand-overs issued up to now stop. Moves forward only, so a replay never ends a later sign-in. */
  endSignIns(at: Date): void {
    if (this.state.signInsEndedAt === null || at > this.state.signInsEndedAt) this.state.signInsEndedAt = at;
  }

  /** Only through permission-writer.ts. Removing every permission also clears the activation (I61). */
  setStaffPermissions(permissions: StaffPermission[], now: Date): void {
    invariant(!this.state.isChild, "error.staff.child");
    invariant(!this.isErased, "error.user.erased");
    const before = this.state.staffPermissions;
    this.state.staffPermissions = permissions;
    if (permissions.length === 0) this.state.backOfficeActivatedAt = null;
    this.raise(identityEvent("StaffPermissionsChanged", now, { userId: this.id, before, after: permissions }));
  }

  /** First verified back-office sign-in; later ones change nothing. */
  activateBackOffice(now: Date): void {
    invariant(this.isStaff && !this.isErased, "error.staff.no_permissions");
    this.state.backOfficeActivatedAt ??= now;
  }

  markRemovedFromAccount(now: Date): void {
    invariant(this.state.isChild, "error.user.not_a_child");
    this.state.removedAt ??= now;
  }

  /**
   * Marks the User erased; they can no longer sign in or be given anything. The profile reference
   * stays until the provider's record is deleted, so an interrupted erasure can finish.
   */
  erase(now: Date): void {
    invariant(!this.isStaff, "error.user.staff_not_erased");
    this.endSignIns(now);
    this.state.erasedAt ??= now;
  }

  /** The provider's record is gone. */
  completeErasure(now: Date): void {
    invariant(this.isErased, "error.user.not_erased");
    this.state.signInProfileRef = null;
    this.raise(identityEvent("UserErased", now, { userId: this.id }));
  }
}

const blank = (id: UserId, now: Date) => ({
  id,
  staffPermissions: [],
  backOfficeActivatedAt: null,
  signInsEndedAt: null,
  removedAt: null,
  erasedAt: null,
  createdAt: now,
});
