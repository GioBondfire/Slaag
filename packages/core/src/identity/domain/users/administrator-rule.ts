import { InvariantViolation } from "../../../shared/kernel/errors.js";
import type { StaffPermission } from "./staff-permission.js";

export interface AdministratorFacts {
  staffPermissions: readonly StaffPermission[];
  backOfficeActivatedAt: Date | null;
  erasedAt: Date | null;
}

/** Has the permission AND has signed in to the back office; a pending invitation never counts (I61). */
export function isActiveAdministrator(u: AdministratorFacts): boolean {
  return u.erasedAt === null && u.backOfficeActivatedAt !== null && u.staffPermissions.includes("system_administrator");
}

/** Refuses a change that would leave nobody able to administer the back office. */
export function requireAnActiveAdministratorRemains(wasActive: boolean, staysActive: boolean, otherActiveAdministrators: number): void {
  if (wasActive && !staysActive && otherActiveAdministrators === 0) throw new InvariantViolation("error.staff.last_administrator");
}
