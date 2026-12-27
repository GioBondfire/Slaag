import type { SendOutcome } from "./send-outcome.js";

/** The one rule that joins the worker's own result and the provider's report: a known acceptance always wins (N22). */
export const mergeOutcome = (knownAccepted: boolean, outcome: SendOutcome): SendOutcome => (knownAccepted ? { kind: "accepted" } : outcome);
