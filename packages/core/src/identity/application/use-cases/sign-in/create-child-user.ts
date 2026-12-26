import type { UserId } from "../../../../shared/kernel/actor.js";
import { User } from "../../../domain/users/user.js";
import { commit, type Deps } from "../../deps.js";

/** Account, when a parent adds a child: a User with the child marker and nothing else (I19, I34). */
export const createChildUser = (deps: Deps) => async (): Promise<UserId> => {
  const user = User.createChild(deps.ids.next("user") as UserId, deps.clock.now());
  await deps.uow.run((ctx) => commit(ctx, ctx.repos.identity.users, user));
  return user.id;
};
