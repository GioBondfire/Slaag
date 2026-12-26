import type { StaffPermission, UserId } from "../../shared/kernel/actor.js";
import type { Principal } from "../domain/contract/principal.js";

/** For the back office's staff check. */
export interface IdentityForBackOfficeResolver {
  authenticate(headers: Headers): Promise<{ principal: Principal; responseCookies: string[] }>;
  /** Read fresh on every request; empty means no access. */
  getCurrentPermissions(userId: UserId): Promise<readonly StaffPermission[]>;
}
