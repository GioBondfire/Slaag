import type { Actor } from "../../../../shared/kernel/actor.js";
import { NotAuthorised } from "../../../../shared/kernel/errors.js";
import type { Deps } from "../../deps.js";

/** At sign-out: this User's registration on this installation, nobody else's (N14). */
export const unregisterPush =
  (deps: Deps) =>
  async ({ actor, installationId }: { actor: Actor; installationId: string }): Promise<void> => {
    if (actor.kind !== "parent" && actor.kind !== "child") throw new NotAuthorised("error.not_authorised");
    if (actor.kind === "child" && actor.via.method === "handOver") return;
    await deps.uow.run(({ repos }) => repos.notifications.registrations.remove(installationId, actor.userId, actor.brandId));
  };
