import type { Principal } from "@slaag/core/identity";
import { type Actor, NotAuthorised, type UserId } from "@slaag/core/shared";
import { clearChildCookies, readChildCookies } from "./child-cookies.js";
import type { WebDeps } from "./composition.js";
import { EdgeRefusal, NOT_SIGNED_IN } from "./errors.js";
import { brandOf } from "./request-facts.js";

export type RequestActor =
  | { kind: "anonymous" }
  /** A handed-over app with no child picked: reaches only the profile picker (I55). */
  | { kind: "profilePicker"; accountId: string; children: readonly UserId[] }
  | { kind: "actor"; actor: Actor; /** `suspended`: a child may only sync earlier answers (I57). */ access: "active" | "suspended" };

export interface RequestContext {
  brandId: string;
  origin: string;
  app: "web" | "android";
  who: RequestActor;
  /** Set-Cookie values to add to the response. */
  cookies: string[];
}

/**
 * Who a request comes from, resolved once (IDENTITY-CONTEXT.md 8.1): brand, credentials, membership,
 * access. The app comes from the route. Android's cookies are never read, nor a browser's bearer token.
 */
export async function resolveRequest(deps: WebDeps, request: Request, app: "web" | "android"): Promise<RequestContext> {
  const { brandId, origin } = brandOf(request, deps);
  const credentials = app === "web" ? readChildCookies(request, origin) : androidChildToken(request);
  const { principal, responseCookies } = await deps.identity.forResolver.authenticate({ headers: request.headers, ...credentials }, { app, brand: brandId }).catch((err) => {
    // Refused, never guessed. Dropping the child's cookies lets the next request through.
    if (err instanceof NotAuthorised && app === "web") throw new EdgeRefusal(err.message, 403, clearChildCookies(origin));
    throw err;
  });
  return { brandId, origin, app, who: await whoIs(deps, principal, brandId, app), cookies: responseCookies };
}

async function whoIs(deps: WebDeps, p: Principal, brandId: string, app: "web" | "android"): Promise<RequestActor> {
  switch (p.kind) {
    case "anonymous":
      return p;
    case "profilePicker":
      return { kind: "profilePicker", accountId: p.accountId, children: p.children };
    case "child": {
      const accountId = await deps.accounts.accountOfChild(p.userId, brandId);
      if (accountId === null) return { kind: "anonymous" };
      const access = p.syncOnly ? "suspended" : await deps.billing.accessOf(accountId, brandId);
      return { kind: "actor", actor: { kind: "child", userId: p.userId, accountId, brandId, via: p.via }, access };
    }
    case "user": {
      const membership = await deps.accounts.membershipOf(p.userId, brandId);
      if (!membership) return { kind: "actor", actor: { kind: "noMembership", userId: p.userId, brandId }, access: "active" };
      const { signInId } = p.signIn;
      // A suspended parent keeps every parent screen: that is where they pay.
      return { kind: "actor", actor: { kind: "parent", userId: p.userId, brandId, ...membership, signInId, authenticatedAt: p.authenticatedAt, method: p.method, app }, access: "active" };
    }
  }
}

/** A child's requests from Android carry the access token as the bearer token: a JWT, unlike a parent's. */
function androidChildToken(request: Request): { childAccessToken?: string } {
  const token = bearerToken(request);
  return token && token.split(".").length === 3 ? { childAccessToken: token } : {};
}

export const bearerToken = (request: Request): string | undefined => /^Bearer (\S+)$/.exec(request.headers.get("authorization") ?? "")?.[1];

export function requireActor(context: RequestContext): Actor {
  if (context.who.kind !== "actor") throw new EdgeRefusal(NOT_SIGNED_IN, 401);
  return context.who.actor;
}
