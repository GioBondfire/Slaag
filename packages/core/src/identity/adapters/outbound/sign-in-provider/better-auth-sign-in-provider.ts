import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { and, eq, gt, isNull, lt, lte, ne } from "@slaag/db/orm";
import { verifyPassword } from "better-auth/crypto";
import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import { InvariantViolation, NotFound } from "../../../../shared/kernel/errors.js";
import type { ProviderHooks } from "../../../application/provider-hooks.js";
import type { ProviderSignIn, SignInProfile, SignInProvider } from "../../../application/ports/sign-in-provider.js";
import { IdentitySettings } from "../../../domain/identity-settings.js";
import { sameScope, type SignInScope } from "../../../domain/sign-in/sign-in-scope.js";
import { type BetterAuthInstance, createBetterAuth, type GoogleClient } from "./better-auth-config.js";
import { flows } from "./flow.js";
import { FORCED_GOOGLE_PROMPT } from "./google-auth-time.js";
import { linkTo } from "./links.js";
import { createSignInHandler, headersFor, localUrl, type SignInHandler } from "./provider-handler.js";
import { providerTables } from "./tables.js";

export interface SignInSite {
  /** e.g. `https://slaag.co.za`; no path. */
  origin: string;
  /** The site's own Google client; null switches Google off. */
  google: GoogleClient | null;
}

export interface BetterAuthOptions {
  db: Db;
  /** Master secret (32+ characters); every instance derives its own from it. */
  secret: string;
  brands: ReadonlyMap<string, SignInSite>;
  backOffice: SignInSite;
  log?: (message: string) => void;
}

const { signInProfile: p, signInMethod: m, signIn: s, verification: v, rateLimit } = providerTables;

/**
 * SignInProvider over Better Auth: one instance per brand and app and one for the back office, all on
 * the same tables (I47, I48). Reads and endings that need no library code go straight to our tables.
 */
export class BetterAuthSignInProvider implements SignInProvider {
  private readonly instances = new Map<string, BetterAuthInstance>();
  private hooks: ProviderHooks | undefined;

  constructor(private readonly o: BetterAuthOptions) {
    if (o.secret.length < 32) throw new Error("identity: the sign-in secret must be at least 32 characters");
  }

  /**
   * The HTTP handler for one scope's sign-in routes. The scope comes from the route that mounts it,
   * never from the client. Takes the hooks here because they need this adapter to exist first.
   */
  handlerFor(scope: SignInScope, hooks: ProviderHooks): SignInHandler {
    this.hooks = hooks;
    return createSignInHandler({
      scope,
      origin: this.site(scope).origin,
      hooks,
      library: (request) => this.instance(scope).handler(request),
      profileOf: async (headers) => (await this.authenticate(headers, scope))?.signIn.profileRef ?? null,
      addressKey: this.derived("client-address"),
    });
  }

  async authenticate(headers: Headers, expectedScope: SignInScope): Promise<{ signIn: ProviderSignIn; responseCookies: string[] } | null> {
    const passed = headersFor({ headers }, expectedScope);
    if (!passed.has(expectedScope.app === "android" ? "authorization" : "cookie")) return null;
    const { response, headers: out } = await this.instance(expectedScope).api.getSession({ headers: passed, returnHeaders: true });
    if (!response) return null;
    const { session, user } = response;
    const scope: SignInScope | null =
      session.scopeApp === "backOffice" ? { app: "backOffice" } : session.scopeBrand ? { app: session.scopeApp as "web" | "android", brand: session.scopeBrand } : null;
    if (!scope || !sameScope(scope, expectedScope) || session.handedOverAt || !user.emailVerified) return null;
    return {
      signIn: { signInId: session.id, profileRef: user.id, method: session.method as "password" | "google", scope, authenticatedAt: session.authenticatedAt },
      responseCookies: expectedScope.app === "android" ? [] : out.getSetCookie(),
    };
  }

  async findProfile(ref: string): Promise<SignInProfile | null> {
    return this.profileWhere(eq(p.id, ref));
  }

  async findProfileByEmail(email: string): Promise<SignInProfile | null> {
    return this.profileWhere(eq(p.email, email));
  }

  private async profileWhere(where: ReturnType<typeof eq>): Promise<SignInProfile | null> {
    const rows = await this.o.db.select({ profile: p, provider: m.providerId }).from(p).leftJoin(m, eq(m.userId, p.id)).where(where);
    const profile = rows[0]?.profile;
    if (!profile) return null;
    const providers = rows.map((r) => r.provider);
    const methods = [...(providers.includes("credential") ? (["password"] as const) : []), ...(providers.includes("google") ? (["google"] as const) : [])];
    return { ref: profile.id, email: profile.email, emailVerified: profile.emailVerified, name: profile.name, methods };
  }

  async createStaffProfile(email: string, name: string): Promise<SignInProfile> {
    await this.o.db.insert(p).values({ id: randomUUID(), email, name, emailVerified: false }).onConflictDoNothing({ target: p.email });
    const profile = await this.findProfileByEmail(email);
    if (!profile) throw new NotFound("SignInProfile", "by email");
    return profile;
  }

  async issueSetPasswordLink(ref: string): Promise<string> {
    return linkTo(this.o.backOffice.origin, "setPassword", await this.issueResetToken(ref, IdentitySettings.setPasswordLinkLifetime));
  }

  /** A row of the library's own reset flow, so `/reset-password` accepts it; replaces earlier ones. */
  private async issueResetToken(ref: string, lifetimeMs: number): Promise<string> {
    const token = randomBytes(24).toString("base64url");
    await this.o.db.delete(v).where(eq(v.value, ref));
    const { internalAdapter } = await this.instance({ app: "backOffice" }).$context;
    await internalAdapter.createVerificationValue({ identifier: `reset-password:${token}`, value: ref, expiresAt: new Date(Date.now() + lifetimeMs) });
    return token;
  }

  async markEmailProven(ref: string): Promise<void> {
    await this.o.db.update(p).set({ emailVerified: true, updatedAt: new Date() }).where(eq(p.id, ref));
    await this.o.db.delete(v).where(eq(v.value, ref));
  }

  async removePassword(ref: string): Promise<void> {
    await this.o.db.delete(m).where(and(eq(m.userId, ref), eq(m.providerId, "credential")));
  }

  async passwordMatches(ref: string, password: string): Promise<boolean> {
    if (password.length === 0 || password.length > 128) return false;
    const [row] = await this.o.db.select({ hash: m.password }).from(m).where(and(eq(m.userId, ref), eq(m.providerId, "credential")));
    return row?.hash ? verifyPassword({ hash: row.hash, password }) : false;
  }

  async startGoogleReauthentication(headers: Headers, signIn: { signInId: string; scope: SignInScope }, returnTo: string): Promise<{ url: string; responseCookies: string[] }> {
    const { origin, google } = this.site(signIn.scope);
    const current = await this.authenticate(headers, signIn.scope);
    const profile = current ? await this.findProfile(current.signIn.profileRef) : null;
    // A parent without Google confirms with their password.
    if (!google || !profile?.methods.includes("google") || current?.signIn.signInId !== signIn.signInId) throw new InvariantViolation("error.auth.reauthentication_failed");
    const { response, headers: out } = await flows.run({ path: "/link-social", language: "", googleAuthTime: null }, () =>
      this.instance(signIn.scope).api.linkSocialAccount({
        headers: headersFor({ headers }, signIn.scope),
        returnHeaders: true,
        body: {
          provider: "google",
          callbackURL: localUrl(origin, returnTo, "/"),
          errorCallbackURL: localUrl(origin, returnTo, "/"),
          disableRedirect: true,
          loginHint: profile.email,
          additionalParams: FORCED_GOOGLE_PROMPT,
          // Kept in the one-time state on the server; the browser only carries its random name.
          additionalData: { signInId: signIn.signInId },
        },
      }),
    );
    return { url: response.url as string, responseCookies: out.getSetCookie() };
  }

  async setAuthenticatedAt(signInId: string, at: Date): Promise<void> {
    await this.o.db.update(s).set({ authenticatedAt: at }).where(eq(s.id, signInId));
  }

  async endSignIn(signInId: string): Promise<void> {
    await this.o.db.delete(s).where(eq(s.id, signInId));
  }

  async endSignIns(ref: string, startedBy: Date, keep?: string): Promise<void> {
    await this.o.db.delete(s).where(and(eq(s.userId, ref), lte(s.createdAt, startedBy), keep ? ne(s.id, keep) : undefined));
  }

  async endSignInsInBrand(ref: string, brandId: string): Promise<void> {
    await this.o.db.delete(s).where(and(eq(s.userId, ref), eq(s.scopeBrand, brandId)));
  }

  async deleteProfile(ref: string): Promise<void> {
    await this.o.db.transaction(async (tx) => {
      await tx.delete(v).where(eq(v.value, ref));
      // Methods and sign-ins go with it (ON DELETE CASCADE).
      await tx.delete(p).where(eq(p.id, ref));
    });
  }

  async handSignInOver(signInId: string, at: Date, until: Date): Promise<void> {
    // Nobody ever learns the new token, so the parent's cookie or bearer token is dead from here on.
    const rows = await this.o.db
      .update(s)
      .set({ token: randomBytes(32).toString("base64url"), handedOverAt: at, expiresAt: until })
      .where(and(eq(s.id, signInId), isNull(s.handedOverAt)))
      .returning({ id: s.id });
    if (rows.length === 0) throw new NotFound("SignIn", signInId);
  }

  async keepHandedOver(signInId: string, until: Date): Promise<void> {
    await this.o.db.update(s).set({ expiresAt: until }).where(and(eq(s.id, signInId), lt(s.expiresAt, until)));
  }

  async signInExists(signInId: string): Promise<boolean> {
    return (await this.o.db.select({ id: s.id }).from(s).where(and(eq(s.id, signInId), gt(s.expiresAt, new Date())))).length > 0;
  }

  async purgeExpired(now: Date): Promise<number> {
    const gone = [
      ...(await this.o.db.delete(s).where(lt(s.expiresAt, now)).returning({ id: s.id })),
      ...(await this.o.db.delete(v).where(lt(v.expiresAt, now)).returning({ id: v.id })),
    ];
    await this.o.db.delete(rateLimit).where(lt(rateLimit.lastRequest, now.getTime() - 86_400_000));
    return gone.length;
  }

  private async ownsGoogleAccount(ref: string, subject: string): Promise<boolean> {
    return (await this.o.db.select({ id: m.id }).from(m).where(and(eq(m.userId, ref), eq(m.providerId, "google"), eq(m.accountId, subject)))).length > 0;
  }

  private site(scope: SignInScope): SignInSite {
    const site = scope.app === "backOffice" ? this.o.backOffice : this.o.brands.get(scope.brand);
    if (!site) throw new NotFound("Brand", scope.app === "backOffice" ? "" : scope.brand);
    return site;
  }

  private derived(purpose: string): string {
    return createHmac("sha256", this.o.secret).update(purpose).digest("base64url");
  }

  private instance(scope: SignInScope): BetterAuthInstance {
    const key = scope.app === "backOffice" ? "backOffice" : `${scope.app}:${scope.brand}`;
    let made = this.instances.get(key);
    if (!made) {
      made = createBetterAuth({
        db: this.o.db,
        scope,
        ...this.site(scope),
        secret: this.derived(`scope:${key}`),
        verificationLinkSecret: this.derived(`scope:${scope.app === "backOffice" ? key : `web:${scope.brand}`}`),
        hooks: () => {
          if (!this.hooks) throw new Error("identity: sign-in hooks are not connected (handlerFor was never called)");
          return this.hooks;
        },
        issueResetToken: (ref, ms) => this.issueResetToken(ref, ms),
        ownsGoogleAccount: (ref, subject) => this.ownsGoogleAccount(ref, subject),
        log: this.o.log ?? ((message) => console.error(message)),
      });
      this.instances.set(key, made);
    }
    return made;
  }
}
