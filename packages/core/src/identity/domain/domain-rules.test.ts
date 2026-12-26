import { describe, expect, it } from "vitest";
import type { ParentActor, UserId } from "../../shared/kernel/actor.js";
import { isFresh, requireFreshSignIn } from "./contract/fresh-sign-in.js";
import { parseDeviceKey } from "./devices/device-key.js";
import { formatLinkCode, LINK_CODE_ALPHABET, linkCodeDeepLink, parseLinkCode } from "./devices/link-code.js";
import { encodeSignedPayload } from "./devices/signed-payload.js";
import { handOverRef, parseHandOverRef } from "./hand-over/hand-over-ref.js";
import { type HandOverFacts, isHandOverLive } from "./hand-over/hand-over-validity.js";
import { authenticatedAtOf, NEVER_PROVEN, provesRecentGoogleSignIn } from "./sign-in/authentication-time.js";
import { decideLinking, forgottenPasswordAnswer } from "./sign-in/linking-rule.js";
import { networkOf } from "./sign-in/network-address.js";
import { passwordProblem } from "./sign-in/password-policy.js";
import { isKeyAccepted, signingKeyProblems } from "./tokens/signing-key-policy.js";
import { isActiveAdministrator, requireAnActiveAdministratorRemains } from "./users/administrator-rule.js";
import { requireMethodAllowed } from "./users/child-sign-in-policy.js";
import { normaliseEmail } from "./users/normalised-email.js";

const NOW = new Date("2027-01-10T08:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const MINUTE = 60_000;

describe("fresh sign-in (AC-A1d, I42, I49)", () => {
  const parent = (over: Partial<ParentActor>): ParentActor => ({
    kind: "parent",
    userId: "u" as UserId,
    accountId: "a",
    brandId: "b",
    owner: true,
    signInId: "s",
    authenticatedAt: NOW,
    method: "password",
    app: "web",
    children: [],
    ...over,
  });
  it("lasts exactly ten minutes", () => {
    expect(isFresh(parent({ authenticatedAt: ago(10 * MINUTE) }), NOW)).toBe(true);
    expect(isFresh(parent({ authenticatedAt: ago(10 * MINUTE + 1) }), NOW)).toBe(false);
  });
  it("Google in the Android app always counts; on the web or with a password it doesn't", () => {
    const old = { authenticatedAt: ago(90 * MINUTE) };
    expect(isFresh(parent({ ...old, method: "google", app: "android" }), NOW)).toBe(true);
    expect(isFresh(parent({ ...old, method: "google", app: "web" }), NOW)).toBe(false);
    expect(isFresh(parent({ ...old, method: "password", app: "android" }), NOW)).toBe(false);
  });
  it("never counts for a child, staff or a sign-in from the future", () => {
    expect(() => requireFreshSignIn({ kind: "child", userId: "c" as UserId, accountId: "a", brandId: "b", via: { method: "linkedDevice", deviceId: "d" } }, NOW)).toThrow("error.auth.sign_in_again");
    expect(isFresh({ kind: "staff", userId: "s" as UserId, permissions: ["system_administrator"] }, NOW)).toBe(false);
    expect(isFresh(parent({ authenticatedAt: ago(-MINUTE) }), NOW)).toBe(false);
  });
  it("a Google sign-in is as old as Google says, and never proven if Google says nothing", () => {
    expect(authenticatedAtOf("password", null, NOW)).toEqual(NOW);
    expect(authenticatedAtOf("google", ago(MINUTE), NOW)).toEqual(ago(MINUTE));
    expect(authenticatedAtOf("google", null, NOW)).toEqual(NEVER_PROVEN);
    expect(authenticatedAtOf("google", ago(-MINUTE), NOW)).toEqual(NOW);
  });
  it("re-authentication with Google needs an auth_time of the last five minutes", () => {
    expect(provesRecentGoogleSignIn(ago(5 * MINUTE), NOW)).toBe(true);
    expect(provesRecentGoogleSignIn(ago(5 * MINUTE + 1000), NOW)).toBe(false);
    expect(provesRecentGoogleSignIn(ago(-2 * MINUTE), NOW)).toBe(false);
    expect(provesRecentGoogleSignIn(null, NOW)).toBe(false);
  });
});

describe("identity linking (I24, I51)", () => {
  it("Google on an unproven address removes the password; on a proven one it keeps it", () => {
    expect(decideLinking({ emailVerified: false, methods: ["password"] }, "google", true)).toEqual({ allowed: true, removePassword: true, provesEmail: true });
    expect(decideLinking({ emailVerified: true, methods: ["password"] }, "google", true)).toEqual({ allowed: true, removePassword: false, provesEmail: false });
  });
  it("never on an email Google hasn't verified, and never a password next to Google", () => {
    expect(decideLinking({ emailVerified: true, methods: ["password"] }, "google", false).allowed).toBe(false);
    expect(decideLinking({ emailVerified: true, methods: ["google"] }, "password", false).allowed).toBe(false);
  });
  it("'forgot password' sends a Google-only User to Google", () => {
    expect(forgottenPasswordAnswer({ emailVerified: true, methods: ["google"] })).toBe("useGoogle");
    expect(forgottenPasswordAnswer({ emailVerified: true, methods: ["google", "password"] })).toBe("resetLink");
    expect(forgottenPasswordAnswer({ emailVerified: false, methods: [] })).toBe("resetLink");
  });
});

describe("passwords and emails", () => {
  it.each(["wagwoord1", "Password123!", "12345678", "springbokke", "aaaaaaaaaa", "Liefling2024"])("refuses the common %s", (p) => expect(passwordProblem(p)).toBe("common"));
  it("needs eight characters and accepts an ordinary one", () => {
    expect(passwordProblem("kortkra")).toBe("tooShort");
    expect(passwordProblem("vier groen kameelperde")).toBeNull();
  });
  it("normalises only case and spaces around it", () => {
    expect(normaliseEmail("  An.Na+skool@Example.TEST ")).toBe("an.na+skool@example.test");
    expect(() => normaliseEmail("geen-adres")).toThrow("error.email.invalid");
  });
  it("counts an IPv6 caller by network, an IPv4 caller by address", () => {
    expect(networkOf("2001:DB8:0:1:aaaa::1")).toBe(networkOf("2001:db8:0:1:ffff:0:0:2"));
    expect(networkOf("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(networkOf("2001:db8:0:1::1")).not.toBe(networkOf("2001:db8:0:2::1"));
    expect(networkOf("::ffff:203.0.113.7")).toBe("203.0.113.7");
  });
});

describe("link codes and device keys", () => {
  it("has no look-alike characters and reads what people type", () => {
    expect(LINK_CODE_ALPHABET).not.toMatch(/[01OIL]/);
    expect(formatLinkCode("K7QM2XRP")).toBe("K7QM-2XRP");
    expect(parseLinkCode(" k7qm 2xrp ")).toBe("K7QM2XRP");
    expect(parseLinkCode("K7QM-2XR")).toBeNull();
    expect(parseLinkCode("K7QM-2XR0")).toBeNull();
  });
  it("keeps the code out of the request the QR link makes", () => expect(new URL(linkCodeDeepLink("https://slaag.test", "K7QM2XRP")).pathname).toBe("/link"));
  it("refuses keys that aren't P-256", () => expect(() => parseDeviceKey("A".repeat(122))).toThrow("error.device.key_invalid"));
  it("fields of the signed payload can't slide into one another", () => {
    const a = encodeSignedPayload({ version: 1, challenge: "ab", linkId: "c", brand: "d" });
    const b = encodeSignedPayload({ version: 1, challenge: "a", linkId: "bc", brand: "d" });
    expect(a).not.toEqual(b);
    expect(encodeSignedPayload({ version: 2, challenge: "ab", linkId: "c", brand: "d" })).toBeNull();
  });
});

describe("hand-over validity (I41, I54, I55)", () => {
  const issue = { parentUserId: "p" as UserId, issuedAt: NOW, signInId: "s" };
  const good: HandOverFacts = {
    parent: { signInsEndedAt: null, erased: false },
    parentSignInExists: true,
    parentOfAccountSince: ago(MINUTE),
    child: { erased: false },
    childInAccount: true,
  };
  it("holds while every fact holds", () => {
    expect(isHandOverLive(issue, good)).toBe(true);
    expect(isHandOverLive(issue, { ...good, parent: { signInsEndedAt: ago(1), erased: false } })).toBe(true);
  });
  it.each<[string, Partial<HandOverFacts>]>([
    ["signed out everywhere at that moment", { parent: { signInsEndedAt: NOW, erased: false } }],
    ["parent erased", { parent: { signInsEndedAt: null, erased: true } }],
    ["parent unknown", { parent: null }],
    ["parent's sign-in gone", { parentSignInExists: false }],
    ["parent removed", { parentOfAccountSince: null }],
    ["parent removed and joined again later", { parentOfAccountSince: ago(-1) }],
    ["child erased", { child: { erased: true } }],
    ["child in no or another account", { childInAccount: false }],
  ])("ends when: %s", (_why, fact) => expect(isHandOverLive(issue, { ...good, ...fact })).toBe(false));
  it("its reference survives a round trip and nonsense doesn't", () => {
    expect(parseHandOverRef(handOverRef(issue))).toEqual(issue);
    expect(parseHandOverRef("p~now~s")).toBeNull();
    expect(parseHandOverRef("p~1~s~x")).toBeNull();
  });
});

describe("signing keys (I44)", () => {
  const retired = (ms: number) => ({ state: "retiring" as const, retiredAt: ago(ms) });
  it("a retired key counts 30 minutes for access tokens and 30 days for hand-overs", () => {
    expect(isKeyAccepted(retired(30 * MINUTE), "childAccess", NOW)).toBe(true);
    expect(isKeyAccepted(retired(30 * MINUTE + 1), "childAccess", NOW)).toBe(false);
    expect(isKeyAccepted(retired(30 * 24 * 60 * MINUTE), "handOver", NOW)).toBe(true);
    expect(isKeyAccepted(retired(30 * 24 * 60 * MINUTE + 1), "handOver", NOW)).toBe(false);
    expect(isKeyAccepted({ state: "verifyOnly" }, "childAccess", NOW)).toBe(true);
  });
  it("tells the operator what to do", () => {
    const DAY = 24 * 60 * MINUTE;
    expect(signingKeyProblems([{ id: "a", status: { state: "current", since: ago(DAY) } }], NOW)).toEqual([]);
    expect(
      signingKeyProblems(
        [
          { id: "a", status: { state: "current", since: ago(181 * DAY) } },
          { id: "b", status: retired(31 * DAY) },
        ],
        NOW,
      ),
    ).toEqual([
      { kind: "rotationDue", keyId: "a" },
      { kind: "removeRetiredKey", keyId: "b" },
    ]);
    expect(signingKeyProblems([{ id: "a", status: { state: "verifyOnly" } }], NOW)).toEqual([{ kind: "noCurrentKey" }]);
  });
});

describe("users", () => {
  it("only an activated administrator counts (I61)", () => {
    const admin = { staffPermissions: ["system_administrator" as const], backOfficeActivatedAt: NOW, erasedAt: null };
    expect(isActiveAdministrator(admin)).toBe(true);
    expect(isActiveAdministrator({ ...admin, backOfficeActivatedAt: null })).toBe(false);
    expect(() => requireAnActiveAdministratorRemains(true, false, 0)).toThrow("error.staff.last_administrator");
    expect(() => requireAnActiveAdministratorRemains(true, false, 1)).not.toThrow();
    expect(() => requireAnActiveAdministratorRemains(false, false, 0)).not.toThrow();
  });
  it("a child holds linked devices only; a parent never holds one (AC-A8, I67)", () => {
    expect(() => requireMethodAllowed({ isChild: true }, "linkedDevice")).not.toThrow();
    for (const m of ["password", "google", "handOver"] as const) expect(() => requireMethodAllowed({ isChild: true }, m)).toThrow("error.sign_in.method_not_allowed");
    expect(() => requireMethodAllowed({ isChild: false }, "linkedDevice")).toThrow();
  });
});
