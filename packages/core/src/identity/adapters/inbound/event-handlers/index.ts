import { z } from "zod";
import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { DeliveredEvent } from "../../../../shared/ports/event-publisher.js";
import type { IdentityApplication } from "../../../application/identity-application.js";

// Account isn't built yet: these are the payloads Identity needs from it. When Account publishes its
// own event types, use those here.
const ChildRemoved = z.object({ childId: z.string(), accountId: z.string() });
const ParentRemoved = z.object({ parentId: z.string(), accountId: z.string() });
const AccountErasureDue = z.object({
  deletionId: z.string(),
  accountId: z.string(),
  brandId: z.string(),
  children: z.array(z.string()),
  usersToErase: z.array(z.string()),
  finalDelivery: z.object({ userId: z.string(), language: z.string() }).nullable(),
});

export type AccountEventsForIdentity = { ChildRemoved: z.infer<typeof ChildRemoved>; ParentRemoved: z.infer<typeof ParentRemoved>; AccountErasureDue: z.infer<typeof AccountErasureDue> };

const actor = SYSTEM("identity-account-events");

/** Identity's handlers for Account's events; apps/worker subscribes them to the outbox relay. Safe to repeat. */
export function identityEventHandlers({ forWorker }: IdentityApplication): Record<keyof AccountEventsForIdentity, ((event: DeliveredEvent) => Promise<void>)[]> {
  return {
    ChildRemoved: [async (e) => forWorker.unlinkRemovedChildDevices({ actor, childId: ChildRemoved.parse(e.payload).childId })],
    ParentRemoved: [async (e) => forWorker.cancelRemovedParentCodes({ actor, ...ParentRemoved.parse(e.payload) })],
    AccountErasureDue: [async (e) => forWorker.eraseIdentityData({ actor, ...AccountErasureDue.parse(e.payload) })],
  };
}
