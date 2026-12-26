import type { SignInScope } from "../../domain/contract/principal.js";

/** One signed-in browser or app, as the provider keeps it. */
export interface ProviderSignIn {
  signInId: string;
  /** The provider's own record of the person; mapped to a UserId by Identity, never published (I62). */
  profileRef: string;
  method: "password" | "google";
  scope: SignInScope;
  authenticatedAt: Date;
}

export interface SignInProfile {
  ref: string;
  email: string;
  emailVerified: boolean;
  name: string;
  methods: readonly ("password" | "google")[];
}

/**
 * The self-hosted sign-in library behind Slaag's words. Its types, table names and IDs stay in the
 * adapter. Operations commit by themselves: they can't join Slaag's transaction, so every use case
 * that combines the two is safe to repeat.
 */
export interface SignInProvider {
  /**
   * The sign-in the request carries, or null: none, ended, handed over, unverified, or stamped with
   * another scope (I48). `responseCookies` must be sent back: they extend a web sign-in in use.
   */
  authenticate(headers: Headers, expectedScope: SignInScope): Promise<{ signIn: ProviderSignIn; responseCookies: string[] } | null>;

  findProfile(ref: string): Promise<SignInProfile | null>;
  findProfileByEmail(email: string): Promise<SignInProfile | null>;
  /** An unverified profile without any method, or the existing one with that email. */
  createStaffProfile(email: string, name: string): Promise<SignInProfile>;
  /** A single-use link that sets a password and proves the address. Replaces earlier ones. */
  issueSetPasswordLink(ref: string): Promise<string>;
  /** Marks the address proven and cancels every outstanding verification and reset link (I51). */
  markEmailProven(ref: string): Promise<void>;
  removePassword(ref: string): Promise<void>;
  passwordMatches(ref: string, password: string): Promise<boolean>;

  /**
   * Sends this browser to Google, which must ask again (I49). The way back is bound to this sign-in and
   * ends in the `googleReauthenticated` hook. `returnTo` is a path on the same site.
   */
  startGoogleReauthentication(headers: Headers, signIn: { signInId: string; scope: SignInScope }, returnTo: string): Promise<{ url: string; responseCookies: string[] }>;

  setAuthenticatedAt(signInId: string, at: Date): Promise<void>;
  endSignIn(signInId: string): Promise<void>;
  /** Ends the profile's sign-ins that started by `startedBy`, except `keep`. */
  endSignIns(ref: string, startedBy: Date, keep?: string): Promise<void>;
  /** Only that brand's web and Android sign-ins; the back office and other brands stay. */
  endSignInsInBrand(ref: string, brandId: string): Promise<void>;
  /** Deletes email, name, methods and sign-ins. Repeating it does nothing. */
  deleteProfile(ref: string): Promise<void>;

  /**
   * Child mode in a browser: the sign-in stops working for the parent at once, but stays findable, so
   * ending every sign-in still reaches the hand-over that names it.
   */
  handSignInOver(signInId: string, at: Date, until: Date): Promise<void>;
  /** Keeps a handed-over sign-in findable while the child mode it started is in use. */
  keepHandedOver(signInId: string, until: Date): Promise<void>;
  signInExists(signInId: string): Promise<boolean>;

  /** Deletes expired sign-ins, links and one-time states. */
  purgeExpired(now: Date): Promise<number>;
}
