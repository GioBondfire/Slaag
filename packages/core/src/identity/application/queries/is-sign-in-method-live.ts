import type { ChildActor } from "../../../shared/kernel/actor.js";
import { parseHandOverRef } from "../../domain/hand-over/hand-over-ref.js";
import { isHandOverLive } from "../../domain/hand-over/hand-over-validity.js";
import type { Deps } from "../deps.js";
import { handOverFacts } from "../hand-over-facts.js";

/**
 * Prep, when a prep session starts (I20, I55): whether the way this child got in still stands. Takes
 * the whole actor. If a fact can't be read it throws, and no session may start (I56).
 */
export const isSignInMethodLive =
  (deps: Deps) =>
  async (child: ChildActor): Promise<boolean> => {
    const { via } = child;
    if (via.method === "linkedDevice") {
      const device = await deps.uow.run(({ repos }) => repos.identity.devices.find(via.deviceId));
      return device !== undefined && device.isActive && device.childId === child.userId && device.brandId === child.brandId;
    }
    const issue = parseHandOverRef(via.handOverRef);
    if (!issue) return false;
    return isHandOverLive(issue, await handOverFacts(deps, issue, { childId: child.userId, accountId: child.accountId, brandId: child.brandId }));
  };
