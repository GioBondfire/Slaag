import type { StaffPermission, UserId } from "../../../../shared/kernel/actor.js";
import { NotFound } from "../../../../shared/kernel/errors.js";
import { requireAnActiveAdministratorRemains } from "../../../domain/users/administrator-rule.js";
import type { User } from "../../../domain/users/user.js";
import { commit, type Ctx, type Deps } from "../../deps.js";
import type { StaffPermissionChange } from "../../ports/repositories.js";

/**
 * The only way staff permissions change (I61): one writer at a time, the last-administrator rule, and
 * an audit record, all in the caller's transaction. `check` runs once the lock is held.
 */
export async function writeStaffPermissions(
  deps: Deps,
  ctx: Ctx,
  input: { userId: UserId; permissions: StaffPermission[]; changedBy: string; reason: StaffPermissionChange["reason"]; check?: () => Promise<void> },
): Promise<User> {
  const { users, permissionChanges } = ctx.repos.identity;
  await users.lockStaffPermissions();
  await input.check?.();
  const user = await users.lock(input.userId);
  if (!user) throw new NotFound("User", input.userId);
  const before = [...user.staffPermissions];
  const wasActive = user.isActiveAdministrator;
  const now = deps.clock.now();
  user.setStaffPermissions(input.permissions, now);
  requireAnActiveAdministratorRemains(wasActive, user.isActiveAdministrator, await users.countActiveAdministrators(user.id));
  await commit(ctx, users, user);
  await permissionChanges.add({ id: deps.ids.next("permission_change"), userId: user.id, changedBy: input.changedBy, before, after: input.permissions, reason: input.reason, changedAt: now });
  return user;
}
