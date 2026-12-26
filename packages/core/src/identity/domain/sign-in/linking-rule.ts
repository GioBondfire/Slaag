/** What the User's provider record holds when another method asks to join it. */
export interface LinkingFacts {
  emailVerified: boolean;
  methods: readonly ("password" | "google")[];
}

export type LinkingDecision = { allowed: false } | { allowed: true; removePassword: boolean; provesEmail: boolean };

/**
 * Identity linking (AC-A1b, I24, I51). Google joins only with an email Google verified. If ours was
 * not proven yet, someone else may have registered the address first: their password goes. A User who
 * has Google cannot add a password.
 */
export function decideLinking(facts: LinkingFacts, method: "password" | "google", googleEmailVerified: boolean): LinkingDecision {
  if (method === "password") return facts.methods.includes("google") ? { allowed: false } : { allowed: true, removePassword: false, provesEmail: false };
  if (!googleEmailVerified) return { allowed: false };
  return { allowed: true, removePassword: !facts.emailVerified, provesEmail: !facts.emailVerified };
}

/** What "forgot password" sends: Google-only Users are told to use Google (I51). */
export function forgottenPasswordAnswer(facts: LinkingFacts): "resetLink" | "useGoogle" {
  return facts.methods.includes("google") && !facts.methods.includes("password") ? "useGoogle" : "resetLink";
}
