/** Identity's published interface: types, events, and two pure rules: fresh sign-in and reading a typed link code. Grants no power by itself. */
export * from "../domain/contract/events.js";
export { FRESH_SIGN_IN_MS, isFresh, requireFreshSignIn } from "../domain/contract/fresh-sign-in.js";
export { parseLinkCode } from "../domain/devices/link-code.js";
export type { PushHolder } from "../domain/contract/push-holder.js";
export type { LinkedDeviceSummary } from "../domain/contract/linked-device-summary.js";
export type { Principal, RequestCredentials, SignInScope } from "../domain/contract/principal.js";
export type { EmailKind, TakenDelivery } from "../domain/contract/taken-delivery.js";
export type * from "./for-account.js";
export type * from "./for-back-office-resolver.js";
export type * from "./for-notifications.js";
export type * from "./for-parent-screens.js";
export type * from "./for-prep.js";
export type * from "./for-resolver.js";
