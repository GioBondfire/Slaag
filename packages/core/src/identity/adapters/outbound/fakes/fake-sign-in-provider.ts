import type { Clock } from "../../../../shared/ports/clock.js";
import { InvariantViolation, NotFound } from "../../../../shared/kernel/errors.js";
import type { ProviderSignIn, SignInProfile, SignInProvider } from "../../../application/ports/sign-in-provider.js";
import { sameScope, type SignInScope } from "../../../domain/sign-in/sign-in-scope.js";

interface Profile {
  ref: string;
  email: string;
  emailVerified: boolean;
  name: string;
  password: string | null;
  google: boolean;
}
interface SignInRow extends ProviderSignIn {
  token: string;
  createdAt: Date;
  handedOver: boolean;
  expiresAt: Date;
}

/** The sign-in provider in memory. Tests start sign-ins with `signIn`; the token goes in a header. */
export class FakeSignInProvider implements SignInProvider {
  private readonly profiles = new Map<string, Profile>();
  private readonly signIns = new Map<string, SignInRow>();
  private n = 0;
  /** Links issued by `issueSetPasswordLink`, newest last. */
  readonly setPasswordLinks: { ref: string; link: string }[] = [];
  /** The next `deleteProfile` or `endSignIns` fails after doing its work, as a lost connection would. */
  failAfterNext: "deleteProfile" | "endSignIns" | null = null;

  constructor(private readonly clock: Clock) {}

  addProfile(input: { email: string; name?: string; password?: string; google?: boolean; emailVerified?: boolean }): string {
    const ref = `profile_${++this.n}`;
    this.profiles.set(ref, { ref, email: input.email, name: input.name ?? "Test Person", password: input.password ?? null, google: input.google ?? false, emailVerified: input.emailVerified ?? true });
    return ref;
  }

  signIn(ref: string, scope: SignInScope, method: "password" | "google" = "password", authenticatedAt = this.clock.now()): { headers: Headers; signInId: string } {
    const signInId = `sign_in_${++this.n}`;
    const token = `token_${this.n}`;
    this.signIns.set(signInId, { signInId, profileRef: ref, method, scope, authenticatedAt, token, createdAt: this.clock.now(), handedOver: false, expiresAt: new Date(this.clock.now().getTime() + 30 * 86_400_000) });
    return { headers: new Headers({ "x-fake-sign-in": token }), signInId };
  }

  async authenticate(headers: Headers, expectedScope: SignInScope) {
    const token = headers.get("x-fake-sign-in");
    const row = [...this.signIns.values()].find((s) => s.token === token);
    if (!row || row.handedOver || row.expiresAt <= this.clock.now() || !sameScope(row.scope, expectedScope) || !this.profiles.get(row.profileRef)?.emailVerified) return null;
    const { signInId, profileRef, method, scope, authenticatedAt } = row;
    return { signIn: { signInId, profileRef, method, scope, authenticatedAt }, responseCookies: [] };
  }

  async findProfile(ref: string): Promise<SignInProfile | null> {
    const p = this.profiles.get(ref);
    if (!p) return null;
    return { ref, email: p.email, emailVerified: p.emailVerified, name: p.name, methods: [...(p.password !== null ? (["password"] as const) : []), ...(p.google ? (["google"] as const) : [])] };
  }
  async findProfileByEmail(email: string) {
    const found = [...this.profiles.values()].find((p) => p.email === email);
    return found ? this.findProfile(found.ref) : null;
  }
  async createStaffProfile(email: string, name: string) {
    const existing = await this.findProfileByEmail(email);
    return existing ?? ((await this.findProfile(this.addProfile({ email, name, emailVerified: false }))) as SignInProfile);
  }
  async issueSetPasswordLink(ref: string) {
    const link = `https://backoffice.test/set-password#token=secret-${++this.n}`;
    this.setPasswordLinks.push({ ref, link });
    return link;
  }
  async markEmailProven(ref: string) {
    const p = this.profiles.get(ref);
    if (p) p.emailVerified = true;
  }
  async removePassword(ref: string) {
    const p = this.profiles.get(ref);
    if (p) p.password = null;
  }
  async passwordMatches(ref: string, password: string) {
    const p = this.profiles.get(ref);
    return p?.password != null && p.password === password;
  }
  async startGoogleReauthentication(_headers: Headers, signIn: { signInId: string }) {
    const row = this.signIns.get(signIn.signInId);
    if (!row || !this.profiles.get(row.profileRef)?.google) throw new InvariantViolation("error.auth.reauthentication_failed");
    return { url: `https://accounts.google.test/?for=${signIn.signInId}`, responseCookies: [] };
  }
  async setAuthenticatedAt(signInId: string, at: Date) {
    const row = this.signIns.get(signInId);
    if (row) row.authenticatedAt = at;
  }
  async endSignIn(signInId: string) {
    this.signIns.delete(signInId);
  }
  async endSignIns(ref: string, startedBy: Date, keep?: string) {
    for (const [id, s] of this.signIns) if (s.profileRef === ref && s.createdAt <= startedBy && id !== keep) this.signIns.delete(id);
    this.maybeFail("endSignIns");
  }
  async endSignInsInBrand(ref: string, brandId: string) {
    for (const [id, s] of this.signIns) if (s.profileRef === ref && s.scope.app !== "backOffice" && s.scope.brand === brandId) this.signIns.delete(id);
  }
  async deleteProfile(ref: string) {
    this.profiles.delete(ref);
    for (const [id, s] of this.signIns) if (s.profileRef === ref) this.signIns.delete(id);
    this.maybeFail("deleteProfile");
  }
  async handSignInOver(signInId: string, _at: Date, until: Date) {
    const row = this.signIns.get(signInId);
    if (!row || row.handedOver) throw new NotFound("SignIn", signInId);
    Object.assign(row, { handedOver: true, token: `unknown_${++this.n}`, expiresAt: until });
  }
  async keepHandedOver(signInId: string, until: Date) {
    const row = this.signIns.get(signInId);
    if (row && row.expiresAt < until) row.expiresAt = until;
  }
  async signInExists(signInId: string) {
    const row = this.signIns.get(signInId);
    return row !== undefined && row.expiresAt > this.clock.now();
  }
  async purgeExpired(now: Date) {
    const gone = [...this.signIns].filter(([, s]) => s.expiresAt < now);
    for (const [id] of gone) this.signIns.delete(id);
    return gone.length;
  }

  private maybeFail(operation: "deleteProfile" | "endSignIns") {
    if (this.failAfterNext !== operation) return;
    this.failAfterNext = null;
    throw new Error(`${operation}: connection lost`);
  }
}
