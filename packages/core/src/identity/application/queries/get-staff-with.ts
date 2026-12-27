import type { StaffPermission, UserId } from "../../../shared/kernel/actor.js";
import type { Deps } from "../deps.js";

/** Who gets a staff alert: active staff holding this very permission (N33). */
export const getStaffWith =
  (deps: Deps) =>
  (permission: StaffPermission): Promise<UserId[]> =>
    deps.uow.run(({ repos }) => repos.identity.users.activeStaffWith(permission));
