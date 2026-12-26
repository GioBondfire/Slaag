import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { IdentityApplication } from "../../../application/identity-application.js";
import type { SigningKeyProblem } from "../../../domain/tokens/signing-key-policy.js";

export const PURGE_EXPIRED_SECRETS_JOB = "identity.purge-expired-secrets";
export const purgeExpiredSecretsJob =
  ({ forWorker }: IdentityApplication) =>
  async () =>
    forWorker.purgeExpiredSecrets({ actor: SYSTEM("identity-purge") });

export const CHECK_SIGNING_KEYS_JOB = "identity.check-signing-keys";
/** `alert` reaches the operator (today: the worker's error log). */
export const checkSigningKeysJob =
  ({ forWorker }: IdentityApplication, alert: (problem: SigningKeyProblem) => void) =>
  async () => {
    for (const problem of await forWorker.checkSigningKeys({ actor: SYSTEM("identity-keys") })) alert(problem);
  };
