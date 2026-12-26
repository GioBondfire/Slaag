import { CHECK_SIGNING_KEYS_JOB, checkSigningKeysJob, identityEventHandlers, PURGE_EXPIRED_SECRETS_JOB, purgeExpiredSecretsJob } from "@slaag/core/identity/worker";
import type { DeliveredEventHandler } from "@slaag/core/shared/adapters";
import type { WorkerDeps } from "../composition.js";

/** Identity's background wiring: its scheduled jobs, and its handlers for Account's events. */
export async function registerIdentity({ jobs, identity }: Pick<WorkerDeps, "jobs" | "identity">): Promise<{ handlers: Record<string, DeliveredEventHandler[]> }> {
  await jobs.handle(PURGE_EXPIRED_SECRETS_JOB, purgeExpiredSecretsJob(identity));
  await jobs.schedule(PURGE_EXPIRED_SECRETS_JOB, "17 * * * *", {});
  await jobs.handle(
    CHECK_SIGNING_KEYS_JOB,
    checkSigningKeysJob(identity, (problem) => console.error("ALERT identity signing keys:", JSON.stringify(problem))),
  );
  await jobs.schedule(CHECK_SIGNING_KEYS_JOB, "23 4 * * *", {});
  return { handlers: identityEventHandlers(identity) };
}
