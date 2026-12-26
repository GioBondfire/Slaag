import { type Actor, requireAdministrator, type StaffPermission, type UserId } from "../../../../shared/kernel/actor.js";
import { staffPermissions } from "../../../domain/users/staff-permission.js";
import type { Deps } from "../../deps.js";
import { writeStaffPermissions } from "./permission-writer.js";

/** System administrator. An empty set removes access from the person's next request on. */
export const changeBackOfficePermissions =
  (deps: Deps) =>
  async (input: { actor: Actor; userId: string; permissions: readonly StaffPermission[] }): Promise<void> => {
    requireAdministrator(input.actor);
    const changedBy = input.actor.kind === "staff" ? input.actor.userId : "";
    await deps.uow.run((ctx) => writeStaffPermissions(deps, ctx, { userId: input.userId as UserId, permissions: staffPermissions(input.permissions), changedBy, reason: "changed" }));
  };
