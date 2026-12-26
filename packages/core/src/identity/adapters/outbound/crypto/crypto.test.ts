import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { LINK_CODE_ALPHABET, parseLinkCode } from "../../../domain/devices/link-code.js";
import { type DeviceKey, parseDeviceKey } from "../../../domain/devices/device-key.js";
import { encodeSignedPayload } from "../../../domain/devices/signed-payload.js";
import { TestDevice } from "../../../test-support/device.js";
import { AesSecretSealer } from "./aes-secret-sealer.js";
import { HmacSecretHasher } from "./hmac-secret-hasher.js";
import { nodeSecretGenerator } from "./node-secret-generator.js";
import { p256DeviceKeyVerifier } from "./p256-device-key-verifier.js";

describe("Identity's crypto adapters", () => {
  it("hashes depend on key and purpose", () => {
    const [a, b] = [new HmacSecretHasher(randomBytes(32)), new HmacSecretHasher(randomBytes(32))];
    expect(a.hash("linkCode", "X")).toBe(a.hash("linkCode", "X"));
    expect(a.hash("linkCode", "X")).not.toBe(b.hash("linkCode", "X"));
    expect(a.hash("linkCode", "X")).not.toBe(a.hash("challenge", "X"));
    expect(() => new HmacSecretHasher(randomBytes(16))).toThrow();
  });

  it("generates valid codes using the whole alphabet, and long challenges", () => {
    const codes = Array.from({ length: 500 }, () => nodeSecretGenerator.linkCode());
    expect(codes.every((c) => parseLinkCode(c) === c)).toBe(true);
    expect(new Set(codes).size).toBe(500);
    expect(new Set(codes.join("")).size).toBe(LINK_CODE_ALPHABET.length);
    expect(Buffer.from(nodeSecretGenerator.challenge(), "base64url")).toHaveLength(32);
  });

  it("sealed text opens only whole, with its key and in its place", () => {
    const sealer = new AesSecretSealer(randomBytes(32));
    const sealed = sealer.seal("https://x.test/#token=geheim", "d1:link");
    expect(sealed).not.toContain("geheim");
    expect(sealer.open(sealed, "d1:link")).toBe("https://x.test/#token=geheim");
    expect(() => sealer.open(sealed, "d2:link")).toThrow();
    expect(() => sealer.open(`${sealed.slice(0, -2)}AA`, "d1:link")).toThrow();
    expect(() => new AesSecretSealer(randomBytes(32)).open(sealed, "d1:link")).toThrow();
  });

  it.each(["web", "android"] as const)("accepts a %s signature and nothing near it", (kind) => {
    const device = new TestDevice(undefined, kind);
    const key = parseDeviceKey(device.deviceKey);
    const payload = (challenge: string, linkId = "l1", brand = "brand_1") => encodeSignedPayload({ version: 1, challenge, linkId, brand }) as Uint8Array;
    const signature = device.sign("abc", "l1");
    const v = p256DeviceKeyVerifier;
    expect(v.isUsable(key)).toBe(true);
    expect(v.verify(key, payload("abc"), signature)).toBe(true);
    expect(v.verify(key, payload("abd"), signature)).toBe(false);
    expect(v.verify(key, payload("abc", "l2"), signature)).toBe(false);
    expect(v.verify(key, payload("abc", "l1", "brand_2"), signature)).toBe(false);
    expect(v.verify(new TestDevice().deviceKey as DeviceKey, payload("abc"), signature)).toBe(false);
    expect(v.verify(key, payload("abc"), "")).toBe(false);
    expect(v.verify(key, payload("abc"), "AAAA")).toBe(false);
  });

  it("refuses a key that is not on the curve", () => {
    const real = Buffer.from(new TestDevice().deviceKey, "base64url");
    real.fill(7, 27);
    expect(p256DeviceKeyVerifier.isUsable(real.toString("base64url") as DeviceKey)).toBe(false);
  });
});
