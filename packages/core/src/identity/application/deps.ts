import type { IdGenerator } from "../../shared/kernel/ids.js";
import type { Clock } from "../../shared/ports/clock.js";
import type { DomainEvent } from "../../shared/ports/event-publisher.js";
import type { UnitOfWork, UnitOfWorkContext } from "../../shared/ports/unit-of-work.js";
import type { UsageLimits } from "../../usage-limits/usage-limits.js";
import type { AccountMembership, BillingAccess } from "./ports/account-reads.js";
import type { IdentityRepositories } from "./ports/repositories.js";
import type { DeviceKeyVerifier, SecretGenerator, SecretHasher, SecretSealer, TokenSigner } from "./ports/security.js";
import type { SignInProvider } from "./ports/sign-in-provider.js";

/** Where links in emails and QR codes point. Comes from the brand record; the back office has its own. */
export interface BrandOrigins {
  originOf(brandId: string): string;
}

/** The outbound adapters Identity's use cases need, handed in by the composition root. */
export interface IdentityAdapters {
  uow: UnitOfWork<{ identity: IdentityRepositories }>;
  clock: Clock;
  ids: IdGenerator;
  signInProvider: SignInProvider;
  tokens: TokenSigner;
  deviceKeys: DeviceKeyVerifier;
  hasher: SecretHasher;
  secrets: SecretGenerator;
  sealer: SecretSealer;
  usageLimits: UsageLimits;
  account: AccountMembership;
  billing: BillingAccess;
  brands: BrandOrigins;
}

export type Deps = IdentityAdapters;
export type Ctx = UnitOfWorkContext<{ identity: IdentityRepositories }>;

/** Saves an aggregate and publishes the events it recorded (same transaction). */
export async function commit<A extends { pullEvents(): DomainEvent[] }>(ctx: Ctx, repo: { save(a: A): Promise<void> }, ...aggregates: A[]): Promise<void> {
  for (const a of aggregates) {
    await repo.save(a);
    await ctx.events.publish(a.pullEvents());
  }
}
