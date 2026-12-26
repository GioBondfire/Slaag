import type { Deps } from "../../deps.js";

/**
 * After a new parent sign-in on an app that was in child mode: ends the sign-in the old hand-over
 * names, so a copy of that hand-over stops too. Called only by the sign-in routes, after success.
 */
export const endReplacedHandOver =
  (deps: Deps) =>
  async (input: { handOverToken: string; brandId: string }): Promise<void> => {
    const verified = await deps.tokens.verify(input.handOverToken, { purpose: "handOver", brandId: input.brandId });
    if (verified.valid) await deps.signInProvider.endSignIn(verified.claims.signInId);
  };
