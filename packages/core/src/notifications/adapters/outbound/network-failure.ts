import type { SendOutcome } from "../../domain/deliveries/send-outcome.js";

/** The connection was never made, so the provider can't have seen the message. */
const NEVER_LEFT = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"]);

/** A failure without an answer: certain only if the connection was never made; otherwise nobody knows. */
export function networkOutcome(err: unknown): SendOutcome {
  for (let e = err as { code?: unknown; cause?: unknown } | undefined; e; e = e.cause as typeof e) {
    if (typeof e.code === "string" && NEVER_LEFT.has(e.code)) return { kind: "tryAgain" };
  }
  return { kind: "unknown" };
}
