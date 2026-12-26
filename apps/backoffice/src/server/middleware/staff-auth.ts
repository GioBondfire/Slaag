import type { Actor } from "@slaag/core/shared";
import { createMiddleware } from "@tanstack/react-start";
import { getRequest, setResponseHeader } from "@tanstack/react-start/server";
import { type BackofficeIdentity, getIdentity } from "../composition.js";
import { ClientError, NOT_SIGNED_IN, rethrowForClient } from "../errors.js";

/** The slice of Identity the staff check needs. */
export type StaffIdentity = Pick<BackofficeIdentity, "forBackOfficeResolver" | "origin">;

/**
 * Who a back-office request comes from: the back-office sign-in, with permissions read fresh, so a
 * revocation counts from the next request (I43). A change must come from the back office's own pages
 * (I53). The use case still authorises.
 */
export async function resolveStaffActor(identity: StaffIdentity, request: Request): Promise<{ actor: Actor; responseCookies: string[] }> {
  if (request.method !== "GET" && request.headers.get("origin") !== identity.origin) throw new ClientError("error.not_authorised", 403);
  const { principal, responseCookies } = await identity.forBackOfficeResolver.authenticate(request.headers);
  if (principal.kind !== "user") throw new ClientError(NOT_SIGNED_IN, 401);
  const permissions = await identity.forBackOfficeResolver.getCurrentPermissions(principal.userId);
  if (permissions.length === 0) throw new ClientError("error.auth.no_back_office_access", 403);
  return { actor: { kind: "staff", userId: principal.userId, permissions }, responseCookies };
}

export const staffAuth = createMiddleware({ type: "function" }).server(async ({ next }) => {
  let actor: Actor;
  try {
    const resolved = await resolveStaffActor(await getIdentity(), getRequest());
    actor = resolved.actor;
    // The provider extends a sign-in in use.
    if (resolved.responseCookies.length > 0) setResponseHeader("set-cookie", resolved.responseCookies);
  } catch (err) {
    return rethrowForClient(err); // 401, not 500
  }
  return next({ context: { actor } });
});
