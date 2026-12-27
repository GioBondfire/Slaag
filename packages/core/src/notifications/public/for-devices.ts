import type { Actor } from "../../shared/kernel/actor.js";

export interface NotificationsForDevices {
  /** At each app start and after a token change. User and sign-in come from the actor, never from the request. `previousToken`: the last one registered from this installation, if it was another. */
  registerPush(input: { actor: Actor; installationId: string; token: string; previousToken?: string; allowed: boolean }): Promise<{ registered: boolean }>;
  /** At sign-out: this User on this installation only. */
  unregisterPush(input: { actor: Actor; installationId: string }): Promise<void>;
}
