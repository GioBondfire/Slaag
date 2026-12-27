import type { MobileIdentityOperation } from "@slaag/contracts/identity";
import { childCookie, clearChildCookie, readChildCookies } from "../child-cookies.js";
import type { WebDeps } from "../composition.js";
import { resolveRequest, requireActor } from "../request-context.js";
import { brandOf, clientAddress, languageOf, requireOwnOrigin } from "../request-facts.js";
import { type RequestOf, type ResponseOf, runOperation } from "./operations.js";

/**
 * An Identity operation from a brand's web page: the same operation as Android's, with the tokens
 * moved out of the answer into httpOnly cookies. A browser holds either a parent's or a child's
 * credentials (I53), so whoever gets in replaces the other.
 */
export async function runOnWeb<N extends MobileIdentityOperation>(deps: WebDeps, request: Request, name: N, input: RequestOf<N>): Promise<{ body: ResponseOf<N>; cookies: string[] }> {
  const { brandId, origin } = brandOf(request, deps);
  requireOwnOrigin(request, origin);
  const cookies: string[] = [];
  const held = readChildCookies(request, origin);
  let handOverEnded = false;
  const answer = (await runOperation(
    name,
    {
      deps,
      brandId,
      app: "web",
      ipAddress: clientAddress(request, deps.trustedProxyHops),
      handOverToken: held.handOverToken,
      handOverEnded: () => {
        handOverEnded = true;
      },
      async resolve() {
        const context = await resolveRequest(deps, request, "web");
        cookies.push(...context.cookies);
        return context;
      },
    },
    input,
  )) as ResponseOf<N> & Tokens;

  const { accessToken, handOverToken, ...body } = answer;
  if (accessToken && answer.accessTokenExpiresAt) cookies.push(childCookie("access", origin, accessToken, new Date(answer.accessTokenExpiresAt)));
  if (handOverToken && answer.handOverExpiresAt) cookies.push(childCookie("handOver", origin, handOverToken, new Date(answer.handOverExpiresAt)));
  if (answer.outcome === "handedOver") cookies.push(clearChildCookie("access", origin));
  if (handOverEnded) cookies.push(clearChildCookie("handOver", origin));
  if (answer.outcome === "notLinked" && (await isRefused(deps, held.childAccessToken, brandId, { ...input, handOverEnded }))) cookies.push(clearChildCookie("access", origin));
  if (accessToken || answer.outcome === "handedOver") cookies.push(...(await signOutParent(deps, request, brandId, origin)));
  return { body: body as ResponseOf<N>, cookies };
}

/**
 * Whether the access token in this browser is the one just refused. All tabs share the cookie, so it
 * may belong to a sibling who is still busy, and that one stays (I64).
 */
async function isRefused(deps: WebDeps, childAccessToken: string | undefined, brandId: string, refused: { childId?: string; linkId?: string; handOverEnded: boolean }): Promise<boolean> {
  if (!childAccessToken) return false;
  const { principal } = await deps.identity.forResolver.authenticate({ headers: new Headers(), childAccessToken }, { app: "web", brand: brandId });
  if (principal.kind !== "child") return true; // run out: no use to anyone
  return principal.via.method === "handOver" ? refused.handOverEnded || principal.userId === refused.childId : principal.via.deviceId === refused.linkId;
}

interface Tokens {
  outcome?: string;
  accessToken?: string;
  accessTokenExpiresAt?: string;
  handOverToken?: string;
  handOverExpiresAt?: string | null;
}

/** Ends the parent's sign-in in this browser, if there is one, and clears its cookies. */
async function signOutParent(deps: WebDeps, request: Request, brandId: string, origin: string): Promise<string[]> {
  if (!request.headers.get("cookie")?.includes("session_token=")) return [];
  const response = await deps.signIn({ app: "web", brand: brandId })(
    new Request(`${origin}/api/auth/sign-out`, { method: "POST", headers: { cookie: request.headers.get("cookie") as string, origin, "content-type": "application/json" }, body: "{}" }),
    { ipAddress: clientAddress(request, deps.trustedProxyHops), language: languageOf(request) },
  );
  return response.headers.getSetCookie();
}

/** Sends a parent who uses Google to Google and back, to confirm it is them (I49). */
export async function startGoogleReauthentication(deps: WebDeps, request: Request, returnTo: string): Promise<{ body: { url: string }; cookies: string[] }> {
  const { origin } = brandOf(request, deps);
  requireOwnOrigin(request, origin);
  const context = await resolveRequest(deps, request, "web");
  const { url, responseCookies } = await deps.identity.forLearnerApp.startGoogleReauthentication({ actor: requireActor(context), headers: request.headers, returnTo });
  return { body: { url }, cookies: [...context.cookies, ...responseCookies] };
}
