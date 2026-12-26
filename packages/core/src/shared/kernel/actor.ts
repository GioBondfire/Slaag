import { NotAuthorised } from "./errors.js";
import type { Id } from "./ids.js";

export type UserId = Id<"User">;

/** Staff permissions from Identity & Access (AC-C35, I40). There is no teacher permission. */
export type StaffPermission = "content_curator" | "moderator" | "system_administrator";

/** How a User signed in, never what they may do (I7). `handOver`: child mode on a parent's app. */
export type SignInMethodKind = "password" | "google" | "linkedDevice" | "handOver";

/**
 * How a child got in: a linked device, or a parent's hand-over. `handOverRef` is opaque: only
 * Identity can read it (packages/core/src/identity/domain/hand-over/hand-over-ref.ts).
 */
export type ChildVia = { method: "linkedDevice"; deviceId: string } | { method: "handOver"; handOverRef: string };

export interface ParentActor {
  kind: "parent";
  userId: UserId;
  accountId: string;
  brandId: string;
  /** The account owner (AC-A1c). */
  owner: boolean;
  /** This one sign-in; re-authentication and hand-over act on it (I48). */
  signInId: string;
  authenticatedAt: Date;
  method: "password" | "google";
  /** From the sign-in's stamped scope, never from the route (I48). */
  app: "web" | "android";
  /** The account's Child members. */
  children: readonly UserId[];
}

export interface ChildActor {
  kind: "child";
  userId: UserId;
  accountId: string;
  brandId: string;
  via: ChildVia;
}

/** Who is acting. Resolved at the edge and passed inward; use cases authorise it (I23, I52). */
export type Actor =
  | ParentActor
  | ChildActor
  /** Signed in, but in no account of this brand yet: reaches only onboarding and invitations. */
  | { kind: "noMembership"; userId: UserId; brandId: string }
  | { kind: "staff"; userId: UserId; permissions: readonly StaffPermission[] }
  | { kind: "system"; process: string };

export const SYSTEM = (process: string): Actor => ({ kind: "system", process });

/** A serialisable reference to who did something, for logs and versions. */
export type ActorRef = { kind: "staff" | "parent" | "child" | "noMembership"; userId: string } | { kind: "system"; process: string };

export function actorRef(actor: Actor): ActorRef {
  return actor.kind === "system" ? { kind: "system", process: actor.process } : { kind: actor.kind, userId: actor.userId };
}

/** The stored form of an ActorRef: "<kind>:<userId or process>". */
export const actorRefText = (a: ActorRef): string => (a.kind === "system" ? `system:${a.process}` : `${a.kind}:${a.userId}`);

/** A system administrator can always act (CONTENT-CONTEXT.md › Roles). */
export function hasPermission(actor: Actor, permission: StaffPermission): boolean {
  if (actor.kind !== "staff") return false;
  return actor.permissions.includes(permission) || actor.permissions.includes("system_administrator");
}

export function requireStaffPermission(actor: Actor, permission: StaffPermission): void {
  if (!hasPermission(actor, permission)) throw new NotAuthorised("error.not_authorised", { required: permission });
}

export function requireCurator(actor: Actor): void {
  requireStaffPermission(actor, "content_curator");
}

export function requireAdministrator(actor: Actor): void {
  requireStaffPermission(actor, "system_administrator");
}

/** Background work (jobs, event handlers) runs as the system; a curator may also trigger it. */
export function requireSystemOrCurator(actor: Actor): void {
  if (actor.kind === "system") return;
  requireCurator(actor);
}

export function requireSystem(actor: Actor): void {
  if (actor.kind !== "system") throw new NotAuthorised("error.not_authorised", { required: "system" });
}

export function requireParent(actor: Actor): asserts actor is ParentActor {
  if (actor.kind !== "parent") throw new NotAuthorised("error.auth.parent_only");
}

/** Any parent of the child's account. A child is never a parent, whatever the method. */
export function requireParentOf(actor: Actor, childId: string): asserts actor is ParentActor {
  requireParent(actor);
  if (!(actor.children as readonly string[]).includes(childId)) throw new NotAuthorised("error.auth.not_your_child");
}

/** The parent who registered and pays (AC-A1c). */
export function requireOwner(actor: Actor): asserts actor is ParentActor {
  requireParent(actor);
  if (!actor.owner) throw new NotAuthorised("error.auth.owner_only");
}

export function requireChild(actor: Actor, childId: string): asserts actor is ChildActor {
  if (actor.kind !== "child" || actor.userId !== childId) throw new NotAuthorised("error.auth.child_only");
}
