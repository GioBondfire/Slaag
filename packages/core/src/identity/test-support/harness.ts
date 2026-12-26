import { randomBytes } from "node:crypto";
import { FixedClock } from "../../shared/adapters/fakes/fakes.js";
import { InMemoryTables } from "../../shared/adapters/fakes/in-memory-tables.js";
import type { Actor, ChildActor, ParentActor, StaffPermission, UserId } from "../../shared/kernel/actor.js";
import { SYSTEM } from "../../shared/kernel/actor.js";
import { sequentialIds } from "../../shared/kernel/ids.js";
import type { DomainEvent } from "../../shared/ports/event-publisher.js";
import { InMemoryUsageLimits } from "../../usage-limits/in-memory-usage-limits.js";
import { AesSecretSealer } from "../adapters/outbound/crypto/aes-secret-sealer.js";
import { HmacSecretHasher } from "../adapters/outbound/crypto/hmac-secret-hasher.js";
import { nodeSecretGenerator } from "../adapters/outbound/crypto/node-secret-generator.js";
import { p256DeviceKeyVerifier } from "../adapters/outbound/crypto/p256-device-key-verifier.js";
import { FakeAccounts, FakeSignInProvider, inMemoryIdentityRepositories, SerialUnitOfWork } from "../adapters/outbound/fakes/index.js";
import { JoseTokenSigner } from "../adapters/outbound/tokens/jose-token-signer.js";
import type { IdentityAdapters } from "../application/deps.js";
import { createIdentityApplication } from "../application/identity-application.js";
import type { IdentityRepositories } from "../application/ports/repositories.js";
import type { SignInScope } from "../domain/contract/principal.js";
import { signingKey } from "./signing-keys.js";

export const BRAND = "brand_1";
export const WEB: SignInScope = { app: "web", brand: BRAND };
export const ANDROID: SignInScope = { app: "android", brand: BRAND };
export const system = SYSTEM("test");

/** Identity on fakes, with the real crypto and token signer (fast, and worth exercising). */
export async function identityHarness() {
  const clock = new FixedClock();
  const tables = new InMemoryTables();
  const usageLimits = new InMemoryUsageLimits(clock);
  const uow = new SerialUnitOfWork<{ identity: IdentityRepositories }>(tables, (t) => ({ identity: inMemoryIdentityRepositories(t, usageLimits) }));
  const provider = new FakeSignInProvider(clock);
  const accounts = new FakeAccounts();
  const deps: IdentityAdapters = {
    uow,
    clock,
    ids: sequentialIds(),
    signInProvider: provider,
    tokens: await JoseTokenSigner.create([signingKey("k1")], clock),
    deviceKeys: p256DeviceKeyVerifier,
    hasher: new HmacSecretHasher(randomBytes(32)),
    secrets: nodeSecretGenerator,
    sealer: new AesSecretSealer(randomBytes(32)),
    usageLimits,
    account: accounts,
    billing: accounts,
    brands: { originOf: (brand) => `https://${brand}.test` },
  };
  const identity = createIdentityApplication(deps);
  const repos = () => uow.repos.identity;
  const events = <T = Record<string, unknown>>(type: string) => uow.outbox.delivered.filter((e: DomainEvent) => e.type === type).map((e) => e.payload as T);

  /** A signed-in parent with their account and children, as the resolver would see them. */
  async function family(options: { name?: string; children?: number; scope?: SignInScope; method?: "password" | "google"; brandId?: string } = {}) {
    const { name = "parent", children: count = 1, scope = WEB, method = "password", brandId = BRAND } = options;
    const accountId = `acc_${name}`;
    const profileRef = provider.addProfile({ email: `${name}@example.test`, ...(method === "password" ? { password: "Correct-horse-9" } : { google: true }) });
    const { headers, signInId } = provider.signIn(profileRef, scope, method);
    const { principal } = await identity.forResolver.authenticate({ headers }, scope);
    if (principal.kind !== "user" || scope.app === "backOffice") throw new Error("not a parent");
    accounts.addParent(principal.userId, accountId, new Date(clock.now().getTime() - 1000));
    const children: UserId[] = [];
    for (let i = 0; i < count; i++) {
      const child = await identity.forAccount.createChildUser();
      accounts.addChild(child, accountId, brandId);
      children.push(child);
    }
    const parent: ParentActor = { kind: "parent", userId: principal.userId, accountId, brandId, owner: true, signInId, authenticatedAt: principal.authenticatedAt, method, app: scope.app, children };
    return { parent, headers, profileRef, accountId, children, child: children[0] as UserId };
  }

  async function staff(permissions: StaffPermission[], options: { name?: string; active?: boolean } = {}): Promise<{ actor: Actor; userId: UserId; profileRef: string }> {
    const { name = "staff", active = true } = options;
    const profileRef = provider.addProfile({ email: `${name}@example.test`, password: "Correct-horse-9" });
    await identity.providerHooks.userCreated({ profileRef, scope: { app: "backOffice" } });
    const user = (await repos().users.findByProfile(profileRef))!;
    user.setStaffPermissions(permissions, clock.now());
    if (active) user.activateBackOffice(clock.now());
    await repos().users.save(user);
    return { actor: { kind: "staff", userId: user.id, permissions }, userId: user.id, profileRef };
  }

  const childActor = (userId: UserId, accountId: string, via: ChildActor["via"], brandId = BRAND): ChildActor => ({ kind: "child", userId, accountId, brandId, via });

  return { identity, deps, clock, provider, accounts, usageLimits, uow, repos, events, family, staff, childActor };
}

export type IdentityHarness = Awaited<ReturnType<typeof identityHarness>>;
