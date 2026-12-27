import type { MobileNotificationsOperation } from "@slaag/contracts/notifications";
import type { WebDeps } from "../composition.js";
import { requireActor, resolveRequest } from "../request-context.js";
import { brandOf, requireOwnOrigin } from "../request-facts.js";
import { type RequestOf, type ResponseOf, runNotificationsOperation } from "./operations.js";

/** The preferences from a parent's browser: cookies, and only from the site's own pages (I53). */
export async function runNotificationsOnWeb<N extends Extract<MobileNotificationsOperation, "preferences" | "set-mute">>(deps: WebDeps, request: Request, name: N, input: RequestOf<N>): Promise<{ body: ResponseOf<N>; cookies: string[] }> {
  requireOwnOrigin(request, brandOf(request, deps).origin);
  const context = await resolveRequest(deps, request, "web");
  return { body: await runNotificationsOperation(name, deps, requireActor(context), input), cookies: context.cookies };
}
