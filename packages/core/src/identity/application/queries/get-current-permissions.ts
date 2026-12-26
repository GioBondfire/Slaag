import type { StaffPermission, UserId } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";

/** Read on every back-office request, so taking permissions away works at once. */
export const getCurrentPermissions =
  (deps: Deps) =>
  async (userId: UserId): Promise<readonly StaffPermission[]> => {
    const user = await deps.uow.run(({ repos }) => repos.identity.users.find(userId));
    return !user || user.isErased ? [] : user.staffPermissions;
  };
