import { MOBILE_NOTIFICATIONS_BASE, type MobileNotificationsOperation, mobileNotificationsOperations } from "@slaag/contracts/notifications";
import type { WebDeps } from "../composition.js";
import { EdgeRefusal, refusalResponse } from "../errors.js";
import { requireActor, resolveRequest } from "../request-context.js";
import { runNotificationsOperation } from "./operations.js";

const isOperation = (name: string): name is MobileNotificationsOperation => Object.hasOwn(mobileNotificationsOperations, name);

/** `/api/mobile/v1/notifications/*`: bearer tokens only, like the rest of the mobile API. */
export async function handleMobileNotifications(deps: WebDeps, request: Request): Promise<Response> {
  try {
    const name = new URL(request.url).pathname.slice(MOBILE_NOTIFICATIONS_BASE.length + 1);
    if (!isOperation(name)) throw new EdgeRefusal("error.not_found", 404);
    if (request.method !== "POST") throw new EdgeRefusal("error.bad_request", 405);
    const actor = requireActor(await resolveRequest(deps, request, "android"));
    const body = await runNotificationsOperation(name, deps, actor, await request.json().catch(() => undefined));
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch (err) {
    return refusalResponse(err);
  }
}
