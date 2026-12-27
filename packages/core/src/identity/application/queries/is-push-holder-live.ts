import type { PushHolder } from "../../domain/contract/push-holder.js";
import type { Deps } from "../deps.js";

/**
 * Whether the sign-in or linked device a phone registered for push with still stands (N13). A
 * sign-in handed over to child mode still counts: the phone is still the parent's.
 */
export const isPushHolderLive =
  (deps: Deps) =>
  async (holder: PushHolder): Promise<boolean> => {
    if (holder.kind === "signIn") return deps.signInProvider.signInExists(holder.id);
    const device = await deps.uow.run(({ repos }) => repos.identity.devices.find(holder.id));
    return device?.isActive ?? false;
  };
