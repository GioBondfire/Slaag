import { createHmac } from "node:crypto";
import type { ProviderHooks } from "../../../application/provider-hooks.js";
import { networkOf } from "../../../domain/sign-in/network-address.js";
import { passwordProblem } from "../../../domain/sign-in/password-policy.js";
import type { SignInScope } from "../../../domain/sign-in/sign-in-scope.js";
import { CLIENT_ADDRESS_HEADER } from "./better-auth-config.js";
import { flows } from "./flow.js";
import { BASE_PATH } from "./links.js";

/** What the edge knows about a request to the sign-in routes. */
export interface SignInRequestContext {
  /** The client's address as the edge established it, never a header the client could set (I66). */
  ipAddress: string;
  language: string;
}

/**
 * The sign-in routes' own answers; the library's shapes, IDs and tokens never reach a client.
 * `token` is Android's bearer token. `key` is an i18n message key.
 */
export type SignInAnswer = { status: "ok"; url?: string; token?: string } | { status: "refused"; key: string };

export type SignInHandler = (request: Request, context: SignInRequestContext) => Promise<Response>;

type Body = Record<string, string>;
type Shape = (body: Body, origin: string) => Record<string, unknown> | null;

const text = (body: Body, ...fields: string[]) => (fields.every((f) => typeof body[f] === "string") ? Object.fromEntries(fields.map((f) => [f, body[f]])) : null);

/** Every endpoint a client may call, and exactly the fields that are passed on. The rest don't exist. */
const ENDPOINTS: Record<string, { apps: readonly SignInScope["app"][]; shape: Shape; counts?: "signIn.failedPassword" | "signIn.emailRequest" }> = {
  "/sign-up/email": { apps: ["web", "android"], shape: (b) => text(b, "name", "email", "password"), counts: "signIn.emailRequest" },
  "/sign-in/email": { apps: ["web", "android", "backOffice"], shape: (b) => text(b, "email", "password"), counts: "signIn.failedPassword" },
  "/send-verification-email": { apps: ["web", "android"], shape: (b) => text(b, "email"), counts: "signIn.emailRequest" },
  "/request-password-reset": { apps: ["web", "android", "backOffice"], shape: (b) => text(b, "email"), counts: "signIn.emailRequest" },
  "/reset-password": { apps: ["web", "backOffice"], shape: (b) => text(b, "token", "newPassword") },
  "/verify-email": { apps: ["web"], shape: (b) => text(b, "token") },
  "/sign-in/social": { apps: ["web", "android", "backOffice"], shape: () => null /* per app, below */ },
  "/sign-out": { apps: ["web", "android", "backOffice"], shape: () => ({}) },
  "/sign-out-everywhere": { apps: ["web", "android", "backOffice"], shape: () => ({}) },
};
const GOOGLE_CALLBACK = "/callback/google";

/** Library codes a person can do something about; everything else is "sign-in failed". */
const KEYS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "error.auth.wrong_email_or_password",
  EMAIL_NOT_VERIFIED: "error.auth.email_not_verified",
  INVALID_EMAIL: "error.email.invalid",
  INVALID_TOKEN: "error.auth.link_not_valid",
  TOKEN_EXPIRED: "error.auth.link_not_valid",
  USER_NOT_FOUND: "error.auth.link_not_valid",
  no_back_office_access: "error.auth.no_back_office_access",
  // Unknown staff address: the same answer as a known one without permissions.
  signup_disabled: "error.auth.no_back_office_access",
  method_not_linked: "error.auth.method_not_linked",
  google_email_not_verified: "error.auth.google_email_not_verified",
  // The library itself links nothing on an email the provider hasn't verified.
  account_not_linked: "error.auth.google_email_not_verified",
  reauthentication_failed: "error.auth.reauthentication_failed",
  access_denied: "error.auth.google_cancelled",
};
const keyOf = (code: unknown) => (typeof code === "string" ? KEYS[code] : undefined) ?? "error.auth.sign_in_failed";

export interface HandlerOptions {
  scope: SignInScope;
  origin: string;
  hooks: ProviderHooks;
  /** The library's own handler. */
  library: (request: Request) => Promise<Response>;
  /** The profile signed in on this request, if any. */
  profileOf: (headers: Headers) => Promise<string | null>;
  /** Hides client addresses from the library's rate-limit table. */
  addressKey: string;
}

/** A closed front door around the library: known endpoints, known fields, our own answers. */
export function createSignInHandler(o: HandlerOptions): SignInHandler {
  const { scope, origin, hooks } = o;
  const base = BASE_PATH[scope.app];

  return async (request, context) => {
    const url = new URL(request.url);
    const path = url.pathname.startsWith(`${base}/`) ? url.pathname.slice(base.length) : "";
    const headers = headersFor(request, scope, standInAddress(context.ipAddress, o.addressKey));
    const run = (path: string, req: Request) => flows.run({ path, language: context.language, googleAuthTime: null }, () => o.library(req));

    // Google sends the browser back here; the library checks its one-time state.
    if (path === GOOGLE_CALLBACK && request.method === "GET" && scope.app !== "android") {
      return redirectOnly(await run(path, new Request(`${origin}${base}${path}${url.search}`, { headers })), origin);
    }

    const endpoint = ENDPOINTS[path];
    if (!endpoint?.apps.includes(scope.app)) return new Response("Not Found", { status: 404 });
    if (request.method !== "POST") return new Response("Method Not Allowed", { status: 405, headers: { allow: "POST" } });
    // A browser always sends Origin with a POST; the mobile API has no cookie to protect (I53).
    if (scope.app !== "android" && request.headers.get("origin") !== origin) return refuse(403, "error.auth.sign_in_failed");

    const body = await jsonBody(request);
    const fields = body && (path === "/sign-in/social" ? googleFields(body, scope, origin) : endpoint.shape(body, origin));
    if (!body || !fields) return refuse(400, "error.auth.sign_in_failed");

    const newPassword = path === "/sign-up/email" ? body.password : path === "/reset-password" ? body.newPassword : undefined;
    if (newPassword !== undefined) {
      const problem = passwordProblem(newPassword);
      if (problem) return refuse(422, problem === "tooShort" ? "error.password.too_short" : "error.password.too_common");
    }

    if (path === "/sign-out-everywhere") {
      const profileRef = await o.profileOf(request.headers);
      if (!profileRef) return refuse(401, "error.auth.not_signed_in");
      await hooks.signedOutEverywhere({ profileRef, scope, at: new Date() });
      headers.set("origin", origin);
      const out = await run("/sign-out", new Request(`${origin}${base}/sign-out`, { method: "POST", headers, body: "{}" }));
      return answer(200, { status: "ok" }, out.headers.getSetCookie());
    }

    // Counted per address asked for, known or not, so the limit reveals nothing either.
    const attempt = endpoint.counts ? await hooks.countAttempt(endpoint.counts, body.email as string) : undefined;
    if (attempt === null) return refuse(429, "error.auth.too_many_attempts");

    headers.set("content-type", "application/json");
    const target = `${origin}${base}${path}`;
    const response = await run(
      path,
      path === "/verify-email"
        ? new Request(`${target}?token=${encodeURIComponent(body.token as string)}`, { headers })
        : new Request(target, { method: "POST", headers, body: JSON.stringify(fields) }),
    );
    if (response.status === 429) return refuse(429, "error.auth.too_many_attempts");
    const result = (await response.json().catch(() => null)) as { code?: unknown; message?: unknown; url?: unknown } | null;
    if (!response.ok) {
      // With an ID token the library wraps the reason in one general code.
      return refuse(response.status, path === "/sign-in/social" ? keyOf(result?.code === "OAUTH_LINK_ERROR" ? result.message : null) : keyOf(result?.code));
    }
    if (endpoint.counts === "signIn.failedPassword") await attempt?.succeeded();
    const token = scope.app === "android" ? response.headers.get("set-auth-token") : null;
    return answer(
      200,
      { status: "ok", ...(path === "/sign-in/social" && typeof result?.url === "string" && result.url ? { url: result.url } : {}), ...(token ? { token } : {}) },
      scope.app === "android" ? [] : response.headers.getSetCookie(),
    );
  };
}

/** Android proves itself with a bearer token and never a cookie; a browser the other way round (I53). */
export function headersFor(request: { headers: Headers }, scope: SignInScope, address?: string): Headers {
  const headers = new Headers();
  const pass = scope.app === "android" ? ["authorization"] : ["cookie", "origin"];
  for (const name of pass) {
    const value = request.headers.get(name);
    if (value !== null) headers.set(name, value);
  }
  if (address) headers.set(CLIENT_ADDRESS_HEADER, address);
  return headers;
}

function googleFields(body: Body, scope: SignInScope, origin: string): Record<string, unknown> | null {
  if (body.provider !== "google") return null;
  if (scope.app === "android") return typeof body.idToken === "string" ? { provider: "google", idToken: { token: body.idToken, ...(typeof body.nonce === "string" ? { nonce: body.nonce } : {}) } } : null;
  return { provider: "google", callbackURL: localUrl(origin, body.returnTo, "/"), errorCallbackURL: localUrl(origin, body.errorReturnTo, "/sign-in"), disableRedirect: true };
}

/** A path on this very site, or the fallback: never somewhere else. */
export function localUrl(origin: string, path: string | undefined, fallback: string): string {
  try {
    const url = new URL(path ?? fallback, origin);
    if (url.origin === origin) return url.href;
  } catch {
    // Fall through.
  }
  return `${origin}${fallback}`;
}

async function jsonBody(request: Request): Promise<Body | null> {
  // JSON only: a plain cross-site form can't send it.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return null;
  try {
    const parsed: unknown = await request.json();
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed) ? (parsed as Body) : null;
  } catch {
    return null;
  }
}

/**
 * A made-up private IPv6 network per caller, so the library can count per address without its table
 * ever holding a real one. All 56 varying bits sit in the first /64, which is what it counts by.
 */
function standInAddress(ip: string, key: string): string {
  const hex = createHmac("sha256", key).update(networkOf(ip)).digest("hex").slice(0, 14);
  return `fd${hex.slice(0, 2)}:${hex.slice(2, 6)}:${hex.slice(6, 10)}:${hex.slice(10, 14)}::1`;
}

function answer(status: number, body: SignInAnswer, cookies: readonly string[] = []): Response {
  const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(JSON.stringify(body), { status, headers });
}

const refuse = (status: number, key: string) => answer(status, { status: "refused", key });

/** Back from Google: on to our own page, with our own message key if something was wrong. */
function redirectOnly(response: Response, origin: string): Response {
  const location = new URL(response.headers.get("location") ?? "/sign-in", origin);
  const to = location.origin === origin ? location : new URL("/sign-in", origin);
  const failed = !response.headers.has("location");
  const code = to.searchParams.get("error");
  to.searchParams.delete("error_description");
  if (code !== null || failed) to.searchParams.set("error", keyOf(code));
  const headers = new Headers({ location: to.href, "cache-control": "no-store" });
  for (const c of response.headers.getSetCookie()) headers.append("set-cookie", c);
  return new Response(null, { status: 302, headers });
}
