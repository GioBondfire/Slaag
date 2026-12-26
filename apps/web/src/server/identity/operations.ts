import { type MobileIdentityOperation, mobileIdentityOperations, refused } from "@slaag/contracts/identity";
import { DomainError } from "@slaag/core/shared";
import type { z } from "zod";
import type { WebDeps } from "../composition.js";
import { EdgeRefusal } from "../errors.js";
import { type RequestContext, requireActor } from "../request-context.js";

type Operations = typeof mobileIdentityOperations;
export type RequestOf<N extends MobileIdentityOperation> = z.infer<Operations[N]["request"]>;
export type ResponseOf<N extends MobileIdentityOperation> = z.infer<Operations[N]["response"]>;

export interface OperationContext {
  deps: WebDeps;
  brandId: string;
  app: "web" | "android";
  ipAddress: string;
  handOverToken: string | undefined;
  /** Told when child mode itself is over, not just refused to one child: the answer doesn't say which (I57). */
  handOverEnded?: () => void;
  /** Resolves the caller; only operations for a signed-in parent call it. */
  resolve: () => Promise<RequestContext>;
}

type Handlers = { [N in MobileIdentityOperation]: (c: OperationContext, input: RequestOf<N>) => Promise<ResponseOf<N>> };

const iso = (d: Date) => d.toISOString();
const isoOrNull = (d: Date | null) => d?.toISOString() ?? null;
const parent = async (c: OperationContext) => requireActor(await c.resolve());

/** Identity's operations once, for the browser and Android alike (review finding 14). */
const handlers: Handlers = {
  "issue-link-code": async (c, { childId }) => {
    const issued = await c.deps.identity.forLearnerApp.issueLinkCode({ actor: await parent(c), childId });
    return { code: issued.code, deepLink: issued.qrPayload, expiresAt: iso(issued.expiresAt) };
  },
  "linked-devices": async (c) => {
    const devices = await c.deps.identity.forParentScreens.getLinkedDevices({ actor: await parent(c) });
    return { devices: devices.map((d) => ({ ...d, linkedAt: iso(d.linkedAt), lastSeenAt: isoOrNull(d.lastSeenAt) })) };
  },
  "unlink-device": async (c, { linkId }) => {
    await c.deps.identity.forLearnerApp.unlinkDevice({ actor: await parent(c), linkId });
    return { outcome: "unlinked" };
  },
  "hand-over": async (c, { endParentSignIn }) => {
    const r = await c.deps.identity.forLearnerApp.handOver({ actor: await parent(c), endParentSignIn });
    return { outcome: "handedOver", parentSignInEnded: r.parentSignInEnded, handOverToken: r.handOverToken, handOverExpiresAt: isoOrNull(r.expiresAt) };
  },
  reauthenticate: async (c, { password }) => {
    const { outcome } = await c.deps.identity.forLearnerApp.reauthenticate({ actor: await parent(c), password });
    return { outcome };
  },
  "renew-hand-over": async (c, { childId }) => {
    if (!c.handOverToken) {
      c.handOverEnded?.();
      return refused("notLinked");
    }
    const r = await c.deps.identity.forLearnerApp.renewHandOverAccess({ handOverToken: c.handOverToken, childId, brandId: c.brandId, app: c.app });
    if (r.outcome === "notLinked") {
      if (!r.handOverGoesOn) c.handOverEnded?.();
      return refused("notLinked");
    }
    const grant = { accessToken: r.accessToken, accessTokenExpiresAt: iso(r.accessTokenExpiresAt), handOverToken: r.handOverToken, handOverExpiresAt: isoOrNull(r.handOverExpiresAt) };
    return r.outcome === "suspended" ? { outcome: "suspended", localDataAction: "clearQuestionsAfterSync", ...grant } : { outcome: "renewed", ...grant };
  },
  "redeem-link-code": async (c, input) => {
    const r = await c.deps.identity.forLearnerApp.redeemLinkCode({ ...input, brandId: c.brandId, platform: c.app, ipAddress: c.ipAddress });
    if (r.outcome === "codeNotValid" || r.outcome === "tryAgain") return refused(r.outcome);
    return r.outcome === "linked" ? { ...r, accessTokenExpiresAt: iso(r.accessTokenExpiresAt) } : r;
  },
  "sign-in-challenge": async (c, { linkId }) => {
    const r = await c.deps.identity.forLearnerApp.issueSignInChallenge({ linkId, ipAddress: c.ipAddress });
    return r.outcome === "issued" ? { ...r, expiresAt: iso(r.expiresAt) } : refused("tryAgain");
  },
  "device-sign-in": async (c, input) => {
    const r = await c.deps.identity.forLearnerApp.signInWithLinkedDevice({ ...input, brandId: c.brandId });
    if (r.outcome === "signedIn") return { ...r, accessTokenExpiresAt: iso(r.accessTokenExpiresAt) };
    return r.outcome === "notLinked" ? refused("notLinked") : refused("tryAgain");
  },
};

/** A child's device acts on these answers, so a failure must be an answer too: keep everything. */
const FOR_A_DEVICE: readonly MobileIdentityOperation[] = ["renew-hand-over", "redeem-link-code", "sign-in-challenge", "device-sign-in"];

export async function runOperation<N extends MobileIdentityOperation>(name: N, context: OperationContext, body: unknown): Promise<ResponseOf<N>> {
  const input = mobileIdentityOperations[name].request.safeParse(body);
  if (!input.success) throw new EdgeRefusal("error.bad_request", 400);
  try {
    return await handlers[name](context, input.data as RequestOf<N>);
  } catch (err) {
    if (!FOR_A_DEVICE.includes(name) || err instanceof DomainError) throw err;
    console.error(`identity: ${name} failed`, err);
    return refused("unavailable") as ResponseOf<N>;
  }
}
