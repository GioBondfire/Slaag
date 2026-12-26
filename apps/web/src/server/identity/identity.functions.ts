import {
  DeviceSignInRequest,
  HandOverRequest,
  IssueLinkCodeRequest,
  type MobileIdentityOperation,
  ReauthenticateRequest,
  RedeemLinkCodeRequest,
  RenewHandOverRequest,
  SignInChallengeRequest,
  UnlinkDeviceRequest,
} from "@slaag/contracts/identity";
import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import { getRequest, setResponseHeader, setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { getDeps, type WebDeps } from "../composition.js";
import { toRefusal } from "../errors.js";
import type { RequestOf, ResponseOf } from "./operations.js";
import { runOnWeb, startGoogleReauthentication } from "./web.js";

// Every one is a POST: they change something or answer with somebody's data, and only a POST always
// carries the Origin that web.ts checks (I53).

const respond = createServerOnlyFn(async <T>(work: (deps: WebDeps, request: Request) => Promise<{ body: T; cookies: string[] }>): Promise<T> => {
  try {
    const { body, cookies } = await work(await getDeps(), getRequest());
    if (cookies.length > 0) setResponseHeader("set-cookie", cookies);
    return body;
  } catch (err) {
    const refusal = toRefusal(err);
    setResponseStatus(refusal.status);
    if (refusal.cookies.length > 0) setResponseHeader("set-cookie", [...refusal.cookies]);
    // The client gets the message key and nothing else.
    throw new Error(refusal.key);
  }
});
const run = createServerOnlyFn(<N extends MobileIdentityOperation>(name: N, input: RequestOf<N>): Promise<ResponseOf<N>> => respond((deps, request) => runOnWeb(deps, request, name, input)));

export const issueLinkCodeFn = createServerFn({ method: "POST" }).validator(IssueLinkCodeRequest).handler(({ data }) => run("issue-link-code", data));
export const linkedDevicesFn = createServerFn({ method: "POST" }).handler(() => run("linked-devices", {}));
export const unlinkDeviceFn = createServerFn({ method: "POST" }).validator(UnlinkDeviceRequest).handler(({ data }) => run("unlink-device", data));
export const handOverFn = createServerFn({ method: "POST" }).validator(HandOverRequest).handler(({ data }) => run("hand-over", data));
export const reauthenticateFn = createServerFn({ method: "POST" }).validator(ReauthenticateRequest).handler(({ data }) => run("reauthenticate", data));
export const reauthenticateWithGoogleFn = createServerFn({ method: "POST" })
  .validator(z.object({ returnTo: z.string().max(500) }))
  .handler(({ data }) => respond((deps, request) => startGoogleReauthentication(deps, request, data.returnTo)));
export const renewHandOverFn = createServerFn({ method: "POST" }).validator(RenewHandOverRequest).handler(({ data }) => run("renew-hand-over", data));
export const redeemLinkCodeFn = createServerFn({ method: "POST" }).validator(RedeemLinkCodeRequest).handler(({ data }) => run("redeem-link-code", data));
export const signInChallengeFn = createServerFn({ method: "POST" }).validator(SignInChallengeRequest).handler(({ data }) => run("sign-in-challenge", data));
export const deviceSignInFn = createServerFn({ method: "POST" }).validator(DeviceSignInRequest).handler(({ data }) => run("device-sign-in", data));
