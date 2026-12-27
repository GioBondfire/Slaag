import { type MobileNotificationsOperation, mobileNotificationsOperations } from "@slaag/contracts/notifications";
import type { Actor } from "@slaag/core/shared";
import type { z } from "zod";
import type { WebDeps } from "../composition.js";
import { EdgeRefusal } from "../errors.js";

type Operations = typeof mobileNotificationsOperations;
export type RequestOf<N extends MobileNotificationsOperation> = z.infer<Operations[N]["request"]>;
export type ResponseOf<N extends MobileNotificationsOperation> = z.infer<Operations[N]["response"]>;
type Handlers = { [N in MobileNotificationsOperation]: (deps: WebDeps["notifications"], actor: Actor, input: RequestOf<N>) => Promise<ResponseOf<N>> };

/** Notifications' operations once, for the browser and Android alike. The use cases decide who may. */
const handlers: Handlers = {
  preferences: async (n, actor) => (await n.forParentScreens.getPreferences(actor)) as ResponseOf<"preferences">,
  "set-mute": async (n, actor, input) => {
    await n.forParentScreens.setMute({ actor, ...input });
    return { outcome: "saved" };
  },
  "register-push": async (n, actor, input) => ({ outcome: (await n.forDevices.registerPush({ actor, ...input })).registered ? "registered" : "notNeeded" }),
  "unregister-push": async (n, actor, input) => {
    await n.forDevices.unregisterPush({ actor, ...input });
    return { outcome: "removed" };
  },
};

export async function runNotificationsOperation<N extends MobileNotificationsOperation>(name: N, deps: WebDeps, actor: Actor, body: unknown): Promise<ResponseOf<N>> {
  const input = mobileNotificationsOperations[name].request.safeParse(body);
  if (!input.success) throw new EdgeRefusal("error.bad_request", 400);
  return handlers[name](deps.notifications, actor, input.data as RequestOf<N>);
}
