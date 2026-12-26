import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import type { Deps } from "../../deps.js";
import { type Invitation, invite } from "./invite.js";

/** Operator's command: only while nobody can administer the back office (I61). */
export const bootstrapFirstAdministrator =
  (deps: Deps) =>
  async (input: { actor: Actor; email: string; language: string }): Promise<Invitation> => {
    requireSystem(input.actor);
    const check = async (users: { countActiveAdministrators(): Promise<number> }) => invariant((await users.countActiveAdministrators()) === 0, "error.staff.administrator_exists");
    await deps.uow.run(({ repos }) => check(repos.identity.users)); // before anything is created
    return invite(deps, { email: input.email, permissions: ["system_administrator"], language: input.language, invitedBy: "system:bootstrap-admin", reason: "bootstrap", check });
  };
