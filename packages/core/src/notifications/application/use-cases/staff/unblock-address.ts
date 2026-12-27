import { type Actor, requireAdministrator, type UserId } from "../../../../shared/kernel/actor.js";
import type { Deps } from "../../deps.js";
import { requireReason } from "./staff-reason.js";

/** Lets email through again once the person confirmed that the address works (N34). Resends nothing. */
export const unblockAddress =
  (deps: Deps) =>
  async (input: { actor: Actor; userId: string; reason: string }): Promise<{ outcome: "unblocked" | "wasNotBlocked" | "noAddress" }> => {
    const { actor, userId } = input;
    requireAdministrator(actor);
    if (actor.kind !== "staff") throw new Error("unreachable");
    const reason = requireReason(input.reason);
    // Often an address that was never proven: the verification email is what bounced.
    const address = await deps.identity.getUnprovenEmailAddress(userId as UserId);
    return deps.uow.run(async ({ repos }) => {
      const { blockedAddresses, staffActions } = repos.notifications;
      const outcome = address === null ? "noAddress" : (await blockedAddresses.remove(deps.addressHasher.hash(address))) ? "unblocked" : "wasNotBlocked";
      await staffActions.add({ id: deps.ids.next("nact"), action: "unblockAddress", deliveryId: null, userId, staffUserId: actor.userId, reason, outcome, at: deps.clock.now() });
      return { outcome };
    });
  };
