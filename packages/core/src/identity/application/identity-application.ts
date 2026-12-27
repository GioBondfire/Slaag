import type { IdentityForAccount } from "../public/for-account.js";
import type { IdentityForBackOfficeResolver } from "../public/for-back-office-resolver.js";
import type { IdentityForNotifications } from "../public/for-notifications.js";
import type { IdentityForParentScreens } from "../public/for-parent-screens.js";
import type { IdentityForPrep } from "../public/for-prep.js";
import type { IdentityForResolver } from "../public/for-resolver.js";
import type { IdentityAdapters } from "./deps.js";
import { createProviderHooks } from "./provider-hooks.js";
import { authenticate } from "./queries/authenticate.js";
import { getEmailAddress, getProvenEmailAddress, isEmailVerified } from "./queries/email-of-user.js";
import { getCurrentPermissions } from "./queries/get-current-permissions.js";
import { getLinkedDevices } from "./queries/get-linked-devices.js";
import { getStaffWith } from "./queries/get-staff-with.js";
import { isPushHolderLive } from "./queries/is-push-holder-live.js";
import { isSignInMethodLive } from "./queries/is-sign-in-method-live.js";
import { supportUserLookup } from "./queries/support-user-lookup.js";
import { takeDelivery } from "./queries/take-delivery.js";
import { cancelRemovedParentCodes } from "./use-cases/devices/cancel-removed-parent-codes.js";
import { issueLinkCode } from "./use-cases/devices/issue-link-code.js";
import { issueSignInChallenge } from "./use-cases/devices/issue-sign-in-challenge.js";
import { redeemLinkCode } from "./use-cases/devices/redeem-link-code.js";
import { signInWithLinkedDevice } from "./use-cases/devices/sign-in-with-linked-device.js";
import { unlinkDevice } from "./use-cases/devices/unlink-device.js";
import { unlinkRemovedChildDevices } from "./use-cases/devices/unlink-removed-child-devices.js";
import { eraseIdentityData } from "./use-cases/erasure/erase-identity-data.js";
import { checkSigningKeys } from "./use-cases/housekeeping/check-signing-keys.js";
import { finishDelivery } from "./use-cases/housekeeping/finish-delivery.js";
import { purgeExpiredSecrets } from "./use-cases/housekeeping/purge-expired-secrets.js";
import { createChildUser } from "./use-cases/sign-in/create-child-user.js";
import { endReplacedHandOver } from "./use-cases/sign-in/end-replaced-hand-over.js";
import { handOver } from "./use-cases/sign-in/hand-over.js";
import { reauthenticate, startGoogleReauthentication } from "./use-cases/sign-in/reauthenticate.js";
import { renewHandOverAccess } from "./use-cases/sign-in/renew-hand-over-access.js";
import { bootstrapFirstAdministrator } from "./use-cases/staff/bootstrap-first-administrator.js";
import { changeBackOfficePermissions } from "./use-cases/staff/change-back-office-permissions.js";
import { inviteBackOfficeUser } from "./use-cases/staff/invite-back-office-user.js";

/**
 * Every Identity use case and query on one set of adapters. The composition root hands each caller
 * only the object meant for it (`forAccount` to Account, `forPrep` to Prep, …).
 */
export function createIdentityApplication(deps: IdentityAdapters) {
  const forResolver: IdentityForResolver = { authenticate: authenticate(deps) };
  const forBackOfficeResolver: IdentityForBackOfficeResolver = {
    authenticate: (headers) => forResolver.authenticate({ headers }, { app: "backOffice" }),
    getCurrentPermissions: getCurrentPermissions(deps),
  };
  const forAccount: IdentityForAccount = { createChildUser: createChildUser(deps), isEmailVerified: isEmailVerified(deps), getEmailAddress: getEmailAddress(deps) };
  const forParentScreens: IdentityForParentScreens = { getLinkedDevices: getLinkedDevices(deps) };
  const forPrep: IdentityForPrep = { isSignInMethodLive: isSignInMethodLive(deps) };
  const forNotifications: IdentityForNotifications = {
    takeDelivery: takeDelivery(deps),
    finishDelivery: finishDelivery(deps),
    getEmailAddress: getProvenEmailAddress(deps),
    getUnprovenEmailAddress: getEmailAddress(deps),
    isPushHolderLive: isPushHolderLive(deps),
    getStaffWith: getStaffWith(deps),
  };

  return {
    forResolver,
    forBackOfficeResolver,
    forAccount,
    forParentScreens,
    forPrep,
    forNotifications,
    /** The web app's and mobile API's own operations. */
    forLearnerApp: {
      reauthenticate: reauthenticate(deps),
      startGoogleReauthentication: startGoogleReauthentication(deps),
      handOver: handOver(deps),
      renewHandOverAccess: renewHandOverAccess(deps),
      endReplacedHandOver: endReplacedHandOver(deps),
      issueLinkCode: issueLinkCode(deps),
      redeemLinkCode: redeemLinkCode(deps),
      issueSignInChallenge: issueSignInChallenge(deps),
      signInWithLinkedDevice: signInWithLinkedDevice(deps),
      unlinkDevice: unlinkDevice(deps),
    },
    forBackOffice: {
      inviteBackOfficeUser: inviteBackOfficeUser(deps),
      changeBackOfficePermissions: changeBackOfficePermissions(deps),
      supportUserLookup: supportUserLookup(deps),
      unlinkDevice: unlinkDevice(deps),
    },
    /** Event handlers, jobs and the operator's command. */
    forWorker: {
      unlinkRemovedChildDevices: unlinkRemovedChildDevices(deps),
      cancelRemovedParentCodes: cancelRemovedParentCodes(deps),
      eraseIdentityData: eraseIdentityData(deps),
      purgeExpiredSecrets: purgeExpiredSecrets(deps),
      checkSigningKeys: checkSigningKeys(deps),
      bootstrapFirstAdministrator: bootstrapFirstAdministrator(deps),
    },
    /** For the sign-in provider's handlers only. */
    providerHooks: createProviderHooks(deps),
  };
}

export type IdentityApplication = ReturnType<typeof createIdentityApplication>;
