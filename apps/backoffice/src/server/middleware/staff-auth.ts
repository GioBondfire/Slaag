import type { Actor, StaffRole, UserId } from "@slaag/core/shared";
import { createMiddleware } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";

const ROLES: readonly StaffRole[] = ["content_curator", "moderator", "system_administrator"];

/**
 * Resolves the signed-in staff user and roles once and puts the actor on the server-function
 * context. Middleware authenticates; the use case authorises.
 *
 * First pass: Identity & Access (Better Auth, staff Google sign-in with an allow-list) is not built
 * yet. Until it is, a development-only header pair identifies the staff user, and only when
 * STAFF_AUTH_DEV=1; otherwise every staff call is refused (CONTENT-IMPLEMENTATION.md › apps).
 */
export function resolveStaffActor(header: (name: string) => string | undefined, env: NodeJS.ProcessEnv = process.env): Actor {
  if (env.STAFF_AUTH_DEV !== "1") throw new Error("staff sign-in is not configured");
  const userId = header("x-dev-staff-user");
  if (!userId) throw new Error("not signed in");
  const roles = (header("x-dev-staff-roles") ?? "")
    .split(",")
    .map((r) => r.trim())
    .filter((r): r is StaffRole => (ROLES as readonly string[]).includes(r));
  return { kind: "staff", userId: userId as UserId, roles };
}

export const staffAuth = createMiddleware({ type: "function" }).server(async ({ next }) =>
  next({ context: { actor: resolveStaffActor((name) => getRequestHeader(name as never)) } }),
);
