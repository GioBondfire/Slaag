import type { StaffPermission } from "../../../shared/kernel/actor.js";
import { invariant } from "../../../shared/kernel/errors.js";

export type { StaffPermission };
export const STAFF_PERMISSIONS: readonly StaffPermission[] = ["content_curator", "moderator", "system_administrator"];

/** Known permissions only, without duplicates, in a fixed order. */
export function staffPermissions(raw: readonly string[]): StaffPermission[] {
  for (const p of raw) invariant((STAFF_PERMISSIONS as readonly string[]).includes(p), "error.staff.unknown_permission", { permission: p });
  return STAFF_PERMISSIONS.filter((p) => raw.includes(p));
}
