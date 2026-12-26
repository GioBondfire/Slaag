import { type Actor, requireSystem } from "../../../../shared/kernel/actor.js";
import { type SigningKeyProblem, signingKeyProblems } from "../../../domain/tokens/signing-key-policy.js";
import type { Deps } from "../../deps.js";

/** Daily: what the operator must do about the signing keys. Changes nothing itself (I44). */
export const checkSigningKeys =
  (deps: Deps) =>
  async (input: { actor: Actor }): Promise<SigningKeyProblem[]> => {
    requireSystem(input.actor);
    return signingKeyProblems(deps.tokens.keys(), deps.clock.now());
  };
