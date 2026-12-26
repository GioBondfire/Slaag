import { describe, expect, it } from "vitest";
import { FixedClock } from "../../../../shared/adapters/fakes/fakes.js";
import type { UserId } from "../../../../shared/kernel/actor.js";
import { issueHandOver } from "../../../domain/hand-over/hand-over-token.js";
import { childAccessClaims } from "../../../domain/tokens/access-token-policy.js";
import { signingKey } from "../../../test-support/signing-keys.js";
import { JoseTokenSigner } from "./jose-token-signer.js";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const access = (now: Date) => childAccessClaims({ childId: "c1" as UserId, brandId: "a", via: { method: "linkedDevice", deviceId: "d1" } }, now);
const handOver = (now: Date, app: "web" | "android" = "android") =>
  issueHandOver({ parentUserId: "p1" as UserId, signInId: "s1", brandId: "a", accountId: "acc", children: ["c1" as UserId], app }, now);

describe("JoseTokenSigner (I45, I65)", () => {
  it("returns exactly what was signed", async () => {
    const clock = new FixedClock();
    const signer = await JoseTokenSigner.create([signingKey("k")], clock);
    for (const claims of [access(clock.now()), handOver(clock.now()), handOver(clock.now(), "web")]) {
      expect(await signer.verify(await signer.sign(claims), { purpose: claims.purpose, brandId: "a" })).toEqual({ valid: true, claims });
    }
  });

  it("refuses the other purpose, another brand, a changed token and an expired one", async () => {
    const clock = new FixedClock();
    const signer = await JoseTokenSigner.create([signingKey("k")], clock);
    const token = await signer.sign(access(clock.now()));
    const refused = async (t: string, e = { purpose: "childAccess" as const, brandId: "a" }) => expect(await signer.verify(t, e)).toEqual({ valid: false });
    expect(await signer.verify(token, { purpose: "handOver", brandId: "a" })).toEqual({ valid: false });
    expect(await signer.verify(await signer.sign(handOver(clock.now())), { purpose: "childAccess", brandId: "a" })).toEqual({ valid: false });
    await refused(token, { purpose: "childAccess", brandId: "b" });
    const [h, p, s] = token.split(".") as [string, string, string];
    await refused(`${h}.${Buffer.from(Buffer.from(p, "base64url").toString().replace("c1", "c2")).toString("base64url")}.${s}`);
    await refused(`${Buffer.from('{"alg":"none","kid":"k"}').toString("base64url")}.${p}.`);
    clock.advance(30 * MINUTE - 1000);
    expect((await signer.verify(token, { purpose: "childAccess", brandId: "a" })).valid).toBe(true);
    clock.advance(1000);
    await refused(token);
  });

  it("survives a two-step rotation, with servers on either side of each step", async () => {
    const clock = new FixedClock();
    const now = clock.now();
    const oldKey = signingKey("old", { state: "current", since: now });
    const newKey = signingKey("new", { state: "verifyOnly" });
    const before = await JoseTokenSigner.create([oldKey], clock);
    const step1 = await JoseTokenSigner.create([oldKey, newKey], clock);
    const step2 = await JoseTokenSigner.create([{ ...oldKey, status: { state: "retiring", retiredAt: now } }, { ...newKey, status: { state: "current", since: now } }], clock);
    const e = { purpose: "childAccess" as const, brandId: "a" };
    for (const from of [before, step1, step2])
      for (const to of from === step2 ? [step1, step2] : [before, step1, step2]) expect((await to.verify(await from.sign(access(now)), e)).valid).toBe(true);
    // A server that missed step one would refuse the new key: why step one exists.
    expect((await before.verify(await step2.sign(access(now)), e)).valid).toBe(false);

    const oldHandOver = await before.sign(handOver(now));
    clock.advance(30 * DAY);
    expect((await step2.verify(oldHandOver, { purpose: "handOver", brandId: "a" })).valid).toBe(true);
    const oldAccess = await before.sign(access(clock.now()));
    expect((await step2.verify(oldAccess, e)).valid).toBe(false); // 30 minutes were up long ago
    clock.advance(1);
    expect((await step2.verify(oldHandOver, { purpose: "handOver", brandId: "a" })).valid).toBe(false);
  });

  it("refuses to start without exactly one current key", async () => {
    const clock = new FixedClock();
    await expect(JoseTokenSigner.create([], clock)).rejects.toThrow("exactly one");
    await expect(JoseTokenSigner.create([signingKey("a"), signingKey("b")], clock)).rejects.toThrow("exactly one");
    await expect(JoseTokenSigner.create([signingKey("a"), signingKey("a", { state: "verifyOnly" })], clock)).rejects.toThrow("share an ID");
  });
});
