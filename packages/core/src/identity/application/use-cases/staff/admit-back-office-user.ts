import { NotAuthorised } from "../../../../shared/kernel/errors.js";
import { commit, type Deps } from "../../deps.js";
import { userForProfile } from "../sign-in/user-for-profile.js";

/**
 * Provider hook, before a back-office sign-in is created. Throws to refuse it: no staff permissions,
 * or an address nobody proved. The first one makes the person active for good (I61).
 */
export const admitBackOfficeUser =
  (deps: Deps) =>
  async (input: { profileRef: string }): Promise<void> => {
    const profile = await deps.signInProvider.findProfile(input.profileRef);
    if (!profile?.emailVerified) throw new NotAuthorised("error.auth.no_back_office_access");
    const { id } = await userForProfile(deps, input.profileRef, { app: "backOffice" });
    await deps.uow.run(async (ctx) => {
      const { users } = ctx.repos.identity;
      const user = await users.lock(id);
      if (!user?.isStaff || user.isErased) throw new NotAuthorised("error.auth.no_back_office_access");
      if (user.backOfficeActivatedAt) return;
      user.activateBackOffice(deps.clock.now());
      await commit(ctx, users, user);
    });
  };
