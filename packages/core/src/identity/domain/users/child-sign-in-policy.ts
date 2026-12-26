import type { SignInMethodKind } from "../../../shared/kernel/actor.js";
import { InvariantViolation } from "../../../shared/kernel/errors.js";

/**
 * The sign-in methods a child User may hold (AC-A8). Year 1: linked devices only. Child mode on a
 * parent's app is borrowed access, not a method of the child (I67). Another method is added here (O-I15).
 */
const CHILD_METHODS: readonly SignInMethodKind[] = ["linkedDevice"];

export function requireMethodAllowed(user: { isChild: boolean }, method: SignInMethodKind): void {
  const allowed = user.isChild ? CHILD_METHODS.includes(method) : method === "password" || method === "google";
  if (!allowed) throw new InvariantViolation("error.sign_in.method_not_allowed", { method });
}
