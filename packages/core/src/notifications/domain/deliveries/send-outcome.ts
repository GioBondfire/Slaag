/** What a provider answered, in Slaag's words. `reason` is a provider's error code, never its text. */
export type SendOutcome =
  | { kind: "accepted" }
  | { kind: "tryAgain"; retryAfterMs?: number }
  | { kind: "refused"; reason: string }
  /** Push only: this installation's address no longer exists. */
  | { kind: "addressGone" }
  /** The request left, and nobody knows whether it was accepted. */
  | { kind: "unknown" };
