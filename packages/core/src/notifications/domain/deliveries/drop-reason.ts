/** Why a delivery wasn't sent, in the order the check asks (§4.4). */
export type DropReason = "stale" | "switchedOff" | "recipientGone" | "noAccess" | "muted" | "noAddress" | "blockedAddress" | "noLongerTrue";

/** Why planning left somebody or some channel out (N34). `nobody`: there was no one to tell. */
export type OmissionReason = "muted" | "noPhone" | "noAccess" | "nobody";
