import type { ChildVia, UserId } from "../../../shared/kernel/actor.js";
import { IdentitySettings } from "../identity-settings.js";

/** A child's 30-minute access token, checked without a store lookup (AC-A12). */
export interface ChildAccessClaims {
  purpose: "childAccess";
  childId: UserId;
  brandId: string;
  via: ChildVia;
  syncOnly: boolean;
  issuedAt: Date;
  expiresAt: Date;
}

export function childAccessClaims(input: Pick<ChildAccessClaims, "childId" | "brandId" | "via"> & { syncOnly?: boolean }, now: Date): ChildAccessClaims {
  return {
    purpose: "childAccess",
    childId: input.childId,
    brandId: input.brandId,
    via: input.via,
    syncOnly: input.syncOnly ?? false,
    issuedAt: now,
    expiresAt: new Date(now.getTime() + IdentitySettings.childAccessTokenLifetime),
  };
}
