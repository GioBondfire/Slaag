import { forgottenPasswordAnswer } from "../domain/sign-in/linking-rule.js";
import type { SignInScope } from "../domain/sign-in/sign-in-scope.js";
import type { Reservation } from "../../usage-limits/usage-limits.js";
import type { Deps } from "./deps.js";
import type { EmailKind } from "./ports/repositories.js";
import { endAllSignIns } from "./use-cases/sign-in/end-all-sign-ins.js";
import { linkSignInMethod } from "./use-cases/sign-in/link-sign-in-method.js";
import { proveEmail } from "./use-cases/sign-in/prove-email.js";
import { confirmGoogleReauthentication } from "./use-cases/sign-in/reauthenticate.js";
import { registerUser } from "./use-cases/sign-in/register-user.js";
import { requestSignInEmail } from "./use-cases/sign-in/request-sign-in-email.js";
import { admitBackOfficeUser } from "./use-cases/staff/admit-back-office-user.js";

/**
 * What the sign-in provider calls when something happens in its own flows. Every hook is safe to
 * repeat; the inbound adapter retries the ones that run after the provider has committed.
 */
export interface ProviderHooks {
  userCreated(input: { profileRef: string; scope: SignInScope }): Promise<void>;
  /** Before a method joins an existing profile. Throws to refuse. */
  methodLinking(input: { profileRef: string; method: "password" | "google"; googleEmailVerified: boolean; scope: SignInScope }): Promise<void>;
  /** Before a back-office sign-in is created. Throws to refuse. */
  backOfficeSignIn(input: { profileRef: string }): Promise<void>;
  emailProven(input: { profileRef: string; scope: SignInScope; at: Date }): Promise<void>;
  passwordReset(input: { profileRef: string; scope: SignInScope; at: Date }): Promise<void>;
  signedOutEverywhere(input: { profileRef: string; scope: SignInScope; at: Date }): Promise<void>;
  /** Throws to refuse. */
  googleReauthenticated(input: { signInId: string; sameGoogleAccount: boolean; authTime: Date | null }): Promise<void>;
  emailRequested(input: { profileRef: string; kind: Extract<EmailKind, "verifyEmail" | "existingSignIn" | "resetPassword">; link: string; scope: SignInScope; language: string }): Promise<void>;
  /** Counts an attempt against an email address; null when it is refused (AC-A1a). */
  countAttempt(limit: "signIn.failedPassword" | "signIn.emailRequest", email: string): Promise<{ succeeded(): Promise<void> } | null>;
}

export function createProviderHooks(deps: Deps): ProviderHooks {
  const email = requestSignInEmail(deps);
  return {
    userCreated: async (input) => void (await registerUser(deps)(input)),
    methodLinking: linkSignInMethod(deps),
    backOfficeSignIn: admitBackOfficeUser(deps),
    emailProven: ({ at, ...input }) => proveEmail(deps)({ ...input, provenAt: at }),
    async passwordReset({ at, ...input }) {
      // Following the link proves the address too, and replaced whatever password there was (I51).
      await proveEmail(deps)({ ...input, provenAt: at });
      await endAllSignIns(deps)({ ...input, at, reason: "passwordReset" });
    },
    signedOutEverywhere: (input) => endAllSignIns(deps)({ ...input, reason: "signOutEverywhere" }),
    googleReauthenticated: confirmGoogleReauthentication(deps),
    async emailRequested(input) {
      const profile = await deps.signInProvider.findProfile(input.profileRef);
      if (!profile) return;
      if (input.kind === "resetPassword" && forgottenPasswordAnswer(profile) === "useGoogle") return email({ ...input, kind: "googleSignIn", link: null });
      await email({ ...input, link: input.kind === "existingSignIn" ? null : input.link });
    },
    async countAttempt(limit, address) {
      const subject = { type: "email", id: deps.hasher.hash("email", address.trim().toLowerCase()) } as const;
      const slot = await deps.usageLimits.reserve([subject], limit, deps.ids.next("attempt")).catch(() => ({ allowed: false }) as const);
      if (!slot.allowed) return null;
      const reservation: Reservation = slot.reservation;
      return { succeeded: () => deps.usageLimits.refund(reservation) };
    },
  };
}

