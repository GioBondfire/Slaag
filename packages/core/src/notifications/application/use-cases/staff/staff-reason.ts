import { invariant } from "../../../../shared/kernel/errors.js";

/** Kept for 12 months, so it must say something, and not become a place for a parent's address. */
export function requireReason(reason: string): string {
  const text = reason.trim();
  invariant(text.length >= 5 && text.length <= 500, "error.notification.reason_required");
  invariant(!text.includes("@"), "error.notification.reason_no_address");
  return text;
}
