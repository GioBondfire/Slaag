import { NotAuthorised } from "./errors.js";
import type { Id } from "./ids.js";

export type UserId = Id<"User">;

/** Staff roles from Identity & Access (AC-C35). There is no teacher role. */
export type StaffRole = "content_curator" | "moderator" | "system_administrator";

/** Who is acting. Resolved at the edge and passed inward; use cases authorise it. */
export type Actor =
  | { kind: "staff"; userId: UserId; roles: readonly StaffRole[] }
  | { kind: "customer"; userId: UserId; role: "parent" | "child"; brandId: string }
  | { kind: "system"; process: string };

export const SYSTEM = (process: string): Actor => ({ kind: "system", process });

/** A serialisable reference to who did something, for logs and versions. */
export type ActorRef = { kind: "staff" | "customer"; userId: string } | { kind: "system"; process: string };

export function actorRef(actor: Actor): ActorRef {
  return actor.kind === "system" ? { kind: "system", process: actor.process } : { kind: actor.kind, userId: actor.userId };
}

/** A system administrator can always act (CONTENT-CONTEXT.md › Roles). */
export function hasRole(actor: Actor, role: StaffRole): boolean {
  if (actor.kind !== "staff") return false;
  return actor.roles.includes(role) || actor.roles.includes("system_administrator");
}

export function requireStaffRole(actor: Actor, role: StaffRole): void {
  if (!hasRole(actor, role)) throw new NotAuthorised("error.not_authorised", { required: role });
}

export function requireCurator(actor: Actor): void {
  requireStaffRole(actor, "content_curator");
}

export function requireAdministrator(actor: Actor): void {
  requireStaffRole(actor, "system_administrator");
}

/** Background work (jobs, event handlers) runs as the system; a curator may also trigger it. */
export function requireSystemOrCurator(actor: Actor): void {
  if (actor.kind === "system") return;
  requireCurator(actor);
}

export function requireSystem(actor: Actor): void {
  if (actor.kind !== "system") throw new NotAuthorised("error.not_authorised", { required: "system" });
}
