import { REPLACED_HAND_OVER_HEADER } from "@slaag/contracts/identity";
import { clearChildCookies, readChildCookies } from "../child-cookies.js";
import type { WebDeps } from "../composition.js";
import { refusalResponse } from "../errors.js";
import { brandOf, clientAddress, languageOf } from "../request-facts.js";

/**
 * The sign-in routes of one app. When a parent signs in where child mode was on, child mode is over:
 * the hand-over ends and, in a browser, the child's cookies go.
 */
export async function handleSignIn(deps: WebDeps, request: Request, app: "web" | "android"): Promise<Response> {
  try {
    const { brandId, origin } = brandOf(request, deps);
    const response = await deps.signIn({ app, brand: brandId })(request, { ipAddress: clientAddress(request, deps.trustedProxyHops), language: languageOf(request) });
    if (!(await signedIn(response, app))) return response;
    const child = readChildCookies(request, origin);
    const handOverToken = app === "web" ? child.handOverToken : request.headers.get(REPLACED_HAND_OVER_HEADER);
    if (handOverToken) {
      // The parent is in either way; what is left of an old hand-over ends by itself later.
      await deps.identity.forLearnerApp.endReplacedHandOver({ handOverToken, brandId }).catch((err) => console.error("identity: ending a replaced hand-over failed", err));
    }
    if (app === "android" || (!child.childAccessToken && !child.handOverToken)) return response;
    const headers = new Headers(response.headers);
    for (const c of clearChildCookies(origin)) headers.append("set-cookie", c);
    return new Response(response.body, { status: response.status, headers });
  } catch (err) {
    return refusalResponse(err);
  }
}

async function signedIn(response: Response, app: "web" | "android"): Promise<boolean> {
  if (app === "web") return response.headers.getSetCookie().some((c) => /session_token=[^;]/.test(c));
  return response.ok && typeof ((await response.clone().json().catch(() => null)) as { token?: unknown } | null)?.token === "string";
}
