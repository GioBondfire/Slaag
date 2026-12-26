import { type Actor, requireParent } from "../../../shared/kernel/actor.js";
import { inSequence } from "../../../shared/kernel/in-sequence.js";
import type { LinkedDeviceSummary } from "../../domain/contract/linked-device-summary.js";
import type { LinkedDevice } from "../../domain/devices/linked-device.js";
import type { Deps } from "../deps.js";

/** The devices linked for the parent's own children in this brand, newest first. */
export const getLinkedDevices =
  (deps: Deps) =>
  async (input: { actor: Actor }): Promise<LinkedDeviceSummary[]> => {
    const { actor } = input;
    requireParent(actor);
    const perChild = await deps.uow.run(({ repos }) => inSequence(actor.children, (c) => repos.identity.devices.ofChild(c, actor.brandId)));
    return perChild
      .flat()
      .filter((d) => d.isActive)
      .map(linkedDeviceSummary)
      .sort((a, b) => b.linkedAt.getTime() - a.linkedAt.getTime());
  };

export function linkedDeviceSummary(device: LinkedDevice): LinkedDeviceSummary {
  const { id, childId, label, platform, linkedAt, linkedBy, lastSeenAt } = device.snapshot();
  return { linkId: id, childId, label, platform, linkedAt, linkedBy, lastSeenAt };
}
