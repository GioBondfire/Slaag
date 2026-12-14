import { type Actor, requireAdministrator } from "../../../../shared/kernel/actor.js";
import type { Deps } from "../../deps.js";

/**
 * Resumes an AI provider held for credit or key problems, once they are fixed: its held tasks are
 * sent at the next collect (within seconds). If the problem is not fixed, the first call holds it
 * again and nothing fails. Administrator (it spends money).
 */
export const resumeAiProvider =
  (deps: Deps) =>
  async (input: { actor: Actor; provider: string }): Promise<void> => {
    requireAdministrator(input.actor);
    await deps.ai.resume(input.provider);
  };
