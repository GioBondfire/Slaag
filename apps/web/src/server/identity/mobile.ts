import { MOBILE_IDENTITY_BASE, type MobileIdentityOperation, mobileIdentityOperations } from "@slaag/contracts/identity";
import type { WebDeps } from "../composition.js";
import { EdgeRefusal, refusalResponse } from "../errors.js";
import { bearerToken, resolveRequest } from "../request-context.js";
import { brandOf, clientAddress } from "../request-facts.js";
import { runOperation } from "./operations.js";

const isOperation = (name: string): name is MobileIdentityOperation => Object.hasOwn(mobileIdentityOperations, name);

/** `/api/mobile/v1/identity/*`: bearer tokens only; cookies are ignored and Origin isn't needed (I53). */
export async function handleMobileIdentity(deps: WebDeps, request: Request): Promise<Response> {
  try {
    const name = new URL(request.url).pathname.slice(MOBILE_IDENTITY_BASE.length + 1);
    if (!isOperation(name)) throw new EdgeRefusal("error.not_found", 404);
    if (request.method !== "POST") throw new EdgeRefusal("error.bad_request", 405);
    const { brandId } = brandOf(request, deps);
    const body = await runOperation(
      name,
      {
        deps,
        brandId,
        app: "android",
        ipAddress: clientAddress(request, deps.trustedProxyHops),
        handOverToken: mobileIdentityOperations[name].credential === "handOver" ? bearerToken(request) : undefined,
        resolve: () => resolveRequest(deps, request, "android"),
      },
      await request.json().catch(() => undefined),
    );
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": "no-store" } });
  } catch (err) {
    return refusalResponse(err);
  }
}
