import type { UserId } from "../../../../shared/kernel/actor.js";
import { scopeBrand, type SignInScope } from "../../../domain/sign-in/sign-in-scope.js";
import { User } from "../../../domain/users/user.js";
import type { Deps } from "../../deps.js";

/**
 * The Slaag User behind a provider profile, created now if a hook never got to it (I62). The User
 * and `UserRegistered` commit together, and two calls at once still make one User.
 */
export async function userForProfile(deps: Pick<Deps, "uow" | "ids" | "clock">, profileRef: string, scope: SignInScope): Promise<User> {
  return deps.uow.run(async ({ repos, events }) => {
    const existing = await repos.identity.users.findByProfile(profileRef);
    if (existing) return existing;
    const user = User.register(deps.ids.next("user") as UserId, profileRef, { brandId: scopeBrand(scope), app: scope.app }, deps.clock.now());
    if (await repos.identity.users.addIfNew(user)) {
      await events.publish(user.pullEvents());
      return user;
    }
    const other = await repos.identity.users.findByProfile(profileRef);
    if (!other) throw new Error("identity: the User for a profile vanished while it was being registered");
    return other;
  });
}
