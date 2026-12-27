import { type BetterAuthOptions, betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError, createEmailVerificationToken, getOAuthState } from "better-auth/api";
import { bearer } from "better-auth/plugins/bearer";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import { DomainError } from "../../../../shared/kernel/errors.js";
import type { ProviderHooks } from "../../../application/provider-hooks.js";
import { IdentitySettings } from "../../../domain/identity-settings.js";
import { authenticatedAtOf, NEVER_PROVEN } from "../../../domain/sign-in/authentication-time.js";
import { MIN_PASSWORD_LENGTH } from "../../../domain/sign-in/password-policy.js";
import { scopeBrand, type SignInScope } from "../../../domain/sign-in/sign-in-scope.js";
import { currentFlow } from "./flow.js";
import { googleAuthTime } from "./google-auth-time.js";
import { BASE_PATH, linkTo } from "./links.js";
import { providerTables } from "./tables.js";

export interface GoogleClient {
  clientId: string;
  clientSecret: string;
}

export interface InstanceOptions {
  db: Db;
  scope: SignInScope;
  /** The site's own origin, e.g. `https://slaag.co.za`. */
  origin: string;
  /** Signs this instance's cookies and links. Different for every scope. */
  secret: string;
  /** Signs verification links: the secret of the brand's web site, where every such link opens. */
  verificationLinkSecret: string;
  google: GoogleClient | null;
  /** Read when a hook runs: the hooks exist only after the application is built. */
  hooks: () => ProviderHooks;
  /** Writes a reset link's row; shared with staff invitations. */
  issueResetToken: (profileRef: string, lifetimeMs: number) => Promise<string>;
  /** Whether this Google account is a sign-in method of the profile. */
  ownsGoogleAccount: (profileRef: string, googleSubject: string) => Promise<boolean>;
  log: (message: string) => void;
}

/** Everything here runs behind provider-handler.ts, which decides what may be called at all. */
export function createBetterAuth(o: InstanceOptions) {
  const { scope, hooks } = o;
  const seconds = (ms: number) => Math.floor(ms / 1000);
  const staff = scope.app === "backOffice";
  const secure = o.origin.startsWith("https://");

  const options = {
    appName: "Slaag",
    baseURL: o.origin,
    basePath: BASE_PATH[scope.app],
    trustedOrigins: [o.origin],
    secret: o.secret,
    telemetry: { enabled: false },
    // Its messages may carry addresses in the arguments, and some in the text.
    logger: { level: "error", log: (level, message) => o.log(`better-auth ${level}: ${message.replace(/\S+@\S+/g, "[email]")}`) },
    onAPIError: { errorURL: `${o.origin}/sign-in` },
    database: drizzleAdapter(o.db, { provider: "pg", schema: providerTables, transaction: true }),

    user: {
      modelName: "signInProfile",
      // Runs before any Google identity is created, linked or let in.
      async validateUserInfo({ user, source }) {
        if (source.method !== "oauth") return;
        const claims = source.oauth?.profile;
        if (user.emailVerified !== true) return { error: "google_email_not_verified" };
        const authTime = googleAuthTime(claims);
        currentFlow().googleAuthTime = authTime;
        // The endpoint that starts a "link" is closed to clients; only re-authentication uses it.
        const state = await getOAuthState().catch(() => null);
        return refusedBy(async () => {
          if (state?.link) {
            const subject = typeof claims?.sub === "string" ? claims.sub : "";
            await hooks().googleReauthenticated({ signInId: String(state.signInId), sameGoogleAccount: await o.ownsGoogleAccount(state.link.userId, subject), authTime });
          } else if (source.action === "link-account") {
            await hooks().methodLinking({ profileRef: user.id as string, method: "google", googleEmailVerified: true, scope });
          }
        });
      },
    },
    account: {
      modelName: "signInMethod",
      updateAccountOnSignIn: false,
      accountLinking: {
        enabled: true,
        trustedProviders: [],
        // Our own rule decides (methodLinking): an unproven password is removed first (I24).
        requireLocalEmailVerified: false,
        // Only re-authentication gets this far, and it compared the Google account itself.
        allowDifferentEmails: true,
      },
    },
    session: {
      modelName: "signIn",
      expiresIn: seconds(scope.app === "android" ? IdentitySettings.androidSignInLifetime : IdentitySettings.webSignInLifetime),
      updateAge: seconds(86_400_000),
      cookieCache: { enabled: false },
      additionalFields: {
        scopeApp: { type: "string", input: false, required: true },
        scopeBrand: { type: "string", input: false, required: false },
        method: { type: "string", input: false, required: true },
        authenticatedAt: { type: "date", input: false, required: true },
        handedOverAt: { type: "date", input: false, required: false },
      },
    },
    verification: { modelName: "verification", storeIdentifier: "hashed" },

    emailAndPassword: {
      enabled: true,
      disableSignUp: staff,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: MIN_PASSWORD_LENGTH,
      maxPasswordLength: 128,
      resetPasswordTokenExpiresIn: seconds(IdentitySettings.resetLinkLifetime),
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, token }) =>
        hooks().emailRequested({ profileRef: user.id, kind: "resetPassword", link: linkTo(o.origin, staff ? "setPassword" : "resetPassword", token), scope, language: currentFlow().language }),
      onPasswordReset: ({ user }) => hooks().passwordReset({ profileRef: user.id, scope, at: new Date() }),
      // The answer on screen is the same as for a new address (I28); only the email differs.
      async onExistingUserSignUp({ user }) {
        const { language } = currentFlow();
        if (user.emailVerified) return hooks().emailRequested({ profileRef: user.id, kind: "existingSignIn", link: "", scope, language });
        // Nobody proved this address yet, and the first password may be a stranger's: start over with a
        // link that proves the address and sets a new password.
        const token = await o.issueResetToken(user.id, IdentitySettings.resetLinkLifetime);
        await hooks().emailRequested({ profileRef: user.id, kind: "resetPassword", link: linkTo(o.origin, "resetPassword", token), scope, language });
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: seconds(IdentitySettings.verificationLinkLifetime),
      async sendVerificationEmail({ user }) {
        // The library's own token is signed for this app; one from Android would fail on the web page.
        const token = await createEmailVerificationToken(o.verificationLinkSecret, user.email, undefined, seconds(IdentitySettings.verificationLinkLifetime), { userId: user.id });
        await hooks().emailRequested({ profileRef: user.id, kind: "verifyEmail", link: linkTo(o.origin, "verifyEmail", token), scope, language: currentFlow().language });
      },
      afterEmailVerification: (user) => hooks().emailProven({ profileRef: user.id, scope, at: new Date() }),
    },
    socialProviders: o.google ? { google: { ...o.google, disableSignUp: staff, includeGrantedScopes: false } } : {},

    databaseHooks: {
      user: { create: { after: (user) => hooks().userCreated({ profileRef: user.id, scope }) } },
      account: {
        create: {
          async before(account) {
            if (account.providerId === "credential" && currentFlow().path === "/reset-password") {
              await throwRefusal(() => hooks().methodLinking({ profileRef: account.userId, method: "password", googleEmailVerified: false, scope }));
            }
            return { data: WITHOUT_TOKENS };
          },
        },
        update: { before: async () => ({ data: WITHOUT_TOKENS }) },
      },
      session: {
        create: {
          async before(session) {
            const { path, googleAuthTime: authTime } = currentFlow();
            const stamp = STAMPS[path]?.(authTime);
            // A way in that nobody thought about gets no sign-in.
            if (!stamp) throw new APIError("FORBIDDEN", { code: "sign_in_refused", message: "sign_in_refused" });
            if (staff) await throwRefusal(() => hooks().backOfficeSignIn({ profileRef: session.userId }));
            return { data: { ...stamp, scopeApp: scope.app, scopeBrand: scopeBrand(scope), ipAddress: null, userAgent: null } };
          },
        },
      },
    },

    rateLimit: {
      enabled: true,
      storage: "database",
      modelName: "rateLimit",
      window: 60,
      max: 100,
      // Per address; a school or a family shares one. Per email address: provider-handler.ts.
      // Every path here needs its own number: the library's default for sign-in paths is 3 in 10 seconds.
      customRules: {
        "/sign-in/social": { window: 60, max: 20 },
        "/sign-in/email": { window: 60, max: 20 },
        "/sign-up/email": { window: 60, max: 10 },
        "/send-verification-email": { window: 60, max: 10 },
        "/request-password-reset": { window: 60, max: 10 },
        "/reset-password": { window: 60, max: 20 },
        "/verify-email": { window: 60, max: 20 },
      },
    },
    advanced: {
      cookiePrefix: staff ? "slaag-staff" : "slaag",
      useSecureCookies: secure,
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure },
      ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS_HEADER] },
    },
    plugins: scope.app === "android" ? [bearer({ requireSignature: true })] : [],
  } satisfies BetterAuthOptions;

  return betterAuth(options);
}

export type BetterAuthInstance = ReturnType<typeof createBetterAuth>;

/** Set by provider-handler.ts to a stand-in for the client's address; whatever a client sends is dropped. */
export const CLIENT_ADDRESS_HEADER = "x-slaag-client-address";

/** Google's tokens open the parent's Google data; Slaag needs none of them, so none are kept. */
const WITHOUT_TOKENS = { accessToken: null, refreshToken: null, idToken: null, accessTokenExpiresAt: null, refreshTokenExpiresAt: null, scope: null };

/** Method and authentication time of a new sign-in, by the endpoint that creates it (I42, I48, I49). */
const STAMPS: Record<string, (authTime: Date | null) => { method: "password" | "google"; authenticatedAt: Date }> = {
  "/sign-in/email": () => ({ method: "password", authenticatedAt: new Date() }),
  // Following a link proves the mailbox, not the password: signed in, but not freshly.
  "/verify-email": () => ({ method: "password", authenticatedAt: NEVER_PROVEN }),
  "/callback/google": (t) => ({ method: "google", authenticatedAt: authenticatedAtOf("google", t, new Date()) }),
  "/sign-in/social": (t) => ({ method: "google", authenticatedAt: authenticatedAtOf("google", t, new Date()) }),
};

/** Slaag's refusals as the library's error codes; anything else stays an error. */
const codeOf = (err: DomainError): string => err.key.replace(/^error\.auth\./, "");

async function refusedBy(work: () => Promise<void>): Promise<{ error: string } | undefined> {
  try {
    await work();
  } catch (err) {
    if (err instanceof DomainError) return { error: codeOf(err) };
    throw err;
  }
}

async function throwRefusal(work: () => Promise<void>): Promise<void> {
  const refusal = await refusedBy(work);
  if (refusal) throw new APIError("FORBIDDEN", { code: refusal.error, message: refusal.error });
}
