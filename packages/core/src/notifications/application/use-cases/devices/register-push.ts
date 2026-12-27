import type { Actor } from "../../../../shared/kernel/actor.js";
import { NotAuthorised } from "../../../../shared/kernel/errors.js";
import type { PushRegistration } from "../../../domain/push/push-registration.js";
import type { Deps } from "../../deps.js";

/** Creates or refreshes the signed-in actor's registration; a new token also replaces `previousToken` for the others on that phone (N33). */
export const registerPush =
  (deps: Deps) =>
  async (input: { actor: Actor; installationId: string; token: string; previousToken?: string; allowed: boolean }): Promise<{ registered: boolean }> => {
    const { actor, installationId, token, previousToken = null, allowed } = input;
    // Child mode on a parent's phone: the parent's own registration already reaches it.
    if (actor.kind === "child" && actor.via.method === "handOver") return { registered: false };
    const { via, userId, brandId } = holderOf(actor);
    await deps.uow.run(({ repos }) =>
      repos.notifications.registrations.register({ id: deps.ids.next("push"), userId, brandId, installationId, token, ...via, allowed, refreshedAt: deps.clock.now() }, previousToken),
    );
    return { registered: true };
  };

function holderOf(actor: Actor): { via: Pick<PushRegistration, "viaKind" | "viaId">; userId: string; brandId: string } {
  if (actor.kind === "parent" && actor.app === "android") return { via: { viaKind: "signIn", viaId: actor.signInId }, userId: actor.userId, brandId: actor.brandId };
  if (actor.kind === "child" && actor.via.method === "linkedDevice") return { via: { viaKind: "linkedDevice", viaId: actor.via.deviceId }, userId: actor.userId, brandId: actor.brandId };
  throw new NotAuthorised("error.not_authorised");
}
