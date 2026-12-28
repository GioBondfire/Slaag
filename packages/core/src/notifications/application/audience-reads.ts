import type { UserId } from "../../shared/kernel/actor.js";
import type { Recipient } from "../domain/catalogue/audience.js";
import type { Notice } from "../domain/notices/notice.js";
import type { Deps } from "./deps.js";

const user = (ref: string): Recipient => ({ kind: "user", ref });

const family = (notice: Notice): { accountId: string; brandId: string } => {
  const { accountId, brandId } = notice;
  if (accountId === null || brandId === null) throw new Error(`${notice.alertType} needs an account and a brand`);
  return { accountId, brandId };
};

/** Who should hear of this now, worked out when it is due, not when it happened (N10). */
export async function recipientsOf(deps: Deps, notice: Notice): Promise<Recipient[]> {
  const { audience } = notice.definition;
  switch (audience.kind) {
    case "heldAddress":
      return [audience.holder === "identity" ? { kind: "heldDelivery", ref: notice.need("heldDeliveryId") } : { kind: "invitation", ref: notice.need("invitationId") }];
    case "staff":
      return (await deps.identity.getStaffWith(audience.permission)).map(user);
    case "owner": {
      const { accountId, brandId } = family(notice);
      const owner = await deps.account.ownerOf(accountId, brandId);
      return owner === null ? [] : [user(owner)];
    }
    case "child": {
      const { accountId, brandId } = family(notice);
      const childId = notice.need("childId");
      return (await deps.account.isChildOf(childId, accountId, brandId)) ? [user(childId)] : [];
    }
    case "parents": {
      const { accountId, brandId } = family(notice);
      const { childId } = notice.subject;
      if (childId !== undefined && !(await deps.account.isChildOf(childId, accountId, brandId))) return [];
      return (await deps.account.parentsOf(accountId, brandId)).map(user);
    }
  }
}

/** Whether this recipient still has the exact role the alert is for (N33). */
export async function stillInAudience(deps: Deps, notice: Notice, recipient: Recipient): Promise<boolean> {
  if (recipient.kind !== "user") return true;
  return (await recipientsOf(deps, notice)).some((r) => r.ref === recipient.ref);
}

export async function hasSubscriptionAccess(deps: Deps, notice: Notice): Promise<boolean> {
  if (!notice.definition.needsAccess) return true;
  const { accountId, brandId } = family(notice);
  return deps.billing.hasSubscriptionAccess(accountId, brandId, "prep");
}

export const emailOf = (deps: Deps, userId: string): Promise<string | null> => deps.identity.getEmailAddress(userId as UserId);
