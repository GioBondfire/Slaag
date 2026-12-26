/**
 * @slaag/core/identity/server: for the apps' composition roots only, enforced by the dependency
 * rules. Order: adapters, application, then each sign-in route's handler with the application's hooks.
 */
export { createIdentityAdapters, type RealIdentityAdapters } from "./adapters/create-identity-adapters.js";
export { type IdentitySecrets, readIdentitySecrets } from "./adapters/identity-secrets.js";
export { type IdentitySites, readIdentitySites } from "./adapters/identity-sites.js";
export { identityRepositories } from "./adapters/outbound/drizzle-repositories/index.js";
export type { SignInAnswer, SignInHandler, SignInRequestContext } from "./adapters/outbound/sign-in-provider/provider-handler.js";
export type { IdentityAdapters } from "./application/deps.js";
export { createIdentityApplication, type IdentityApplication } from "./application/identity-application.js";
export type { AccountMembership, BillingAccess } from "./application/ports/account-reads.js";
