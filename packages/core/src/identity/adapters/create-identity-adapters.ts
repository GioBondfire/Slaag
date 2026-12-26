import { DrizzleUnitOfWork } from "../../shared/adapters/drizzle/drizzle-unit-of-work.js";
import type { Db } from "../../shared/adapters/drizzle/types.js";
import { systemClock } from "../../shared/adapters/system-clock.js";
import { NotFound } from "../../shared/kernel/errors.js";
import { randomIds } from "../../shared/kernel/ids.js";
import { DrizzleUsageLimits } from "../../usage-limits/drizzle-usage-limits.js";
import type { IdentityAdapters } from "../application/deps.js";
import type { AccountMembership, BillingAccess } from "../application/ports/account-reads.js";
import type { ProviderHooks } from "../application/provider-hooks.js";
import { identityEventOrderKey } from "../domain/contract/events.js";
import type { SignInScope } from "../domain/contract/principal.js";
import type { IdentitySecrets } from "./identity-secrets.js";
import type { IdentitySites } from "./identity-sites.js";
import { retryingHooks } from "./inbound/provider-hooks/retrying-hooks.js";
import { AesSecretSealer } from "./outbound/crypto/aes-secret-sealer.js";
import { HmacSecretHasher } from "./outbound/crypto/hmac-secret-hasher.js";
import { nodeSecretGenerator } from "./outbound/crypto/node-secret-generator.js";
import { p256DeviceKeyVerifier } from "./outbound/crypto/p256-device-key-verifier.js";
import { identityRepositories } from "./outbound/drizzle-repositories/index.js";
import { BetterAuthSignInProvider } from "./outbound/sign-in-provider/better-auth-sign-in-provider.js";
import type { SignInHandler } from "./outbound/sign-in-provider/provider-handler.js";
import { JoseTokenSigner } from "./outbound/tokens/jose-token-signer.js";
import { unconfiguredAccountMembership, unconfiguredBillingAccess } from "./outbound/unconfigured-reads.js";

export type RealIdentityAdapters = IdentityAdapters & {
  /** A sign-in route's handler. Call it after the application is built, with its `providerHooks`. */
  signInHandlerFor(scope: SignInScope, hooks: ProviderHooks): SignInHandler;
};

/**
 * All of Identity's real adapters. Account's and Billing's read sides come first and need only the
 * database, so the two contexts never wait for each other (module-structure review, finding 4).
 */
export async function createIdentityAdapters(options: {
  db: Db;
  secrets: IdentitySecrets;
  sites: IdentitySites;
  account?: AccountMembership;
  billing?: BillingAccess;
  log?: (message: string) => void;
}): Promise<RealIdentityAdapters> {
  const { db, secrets, sites, log } = options;
  const signInProvider = new BetterAuthSignInProvider({ db, secret: secrets.signInSecret, ...sites, ...(log ? { log } : {}) });
  return {
    uow: new DrizzleUnitOfWork(db, (tx) => ({ identity: identityRepositories(tx) }), "identity", identityEventOrderKey),
    clock: systemClock,
    ids: randomIds,
    signInProvider,
    tokens: await JoseTokenSigner.create(secrets.signingKeys, systemClock),
    deviceKeys: p256DeviceKeyVerifier,
    hasher: new HmacSecretHasher(secrets.hashKey),
    secrets: nodeSecretGenerator,
    sealer: new AesSecretSealer(secrets.sealKey),
    usageLimits: new DrizzleUsageLimits(db, systemClock),
    account: options.account ?? unconfiguredAccountMembership,
    billing: options.billing ?? unconfiguredBillingAccess,
    brands: {
      originOf(brandId) {
        const site = sites.brands.get(brandId);
        if (!site) throw new NotFound("Brand", brandId);
        return site.origin;
      },
    },
    signInHandlerFor: (scope, hooks) => signInProvider.handlerFor(scope, retryingHooks(hooks)),
  };
}
