import { createSign, generateKeyPairSync, type KeyObject } from "node:crypto";
import { encodeSignedPayload } from "../domain/devices/signed-payload.js";

/** A child's device: holds a private key that never leaves it, and signs challenges with it. */
export class TestDevice {
  readonly deviceKey: string;
  private readonly privateKey: KeyObject;

  constructor(
    readonly installationId = crypto.randomUUID(),
    /** Browsers sign in raw form, Android in DER. */
    private readonly kind: "web" | "android" = "web",
  ) {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    this.privateKey = privateKey;
    this.deviceKey = publicKey.export({ type: "spki", format: "der" }).toString("base64url");
  }

  redemption(code: string, brandId = "brand_1", ipAddress = "203.0.113.7") {
    return { code, brandId, ipAddress, installationId: this.installationId, deviceKey: this.deviceKey, label: "Test device", platform: this.kind };
  }

  sign(challenge: string, linkId: string, brand = "brand_1"): string {
    const payload = encodeSignedPayload({ version: 1, challenge, linkId, brand }) as Uint8Array;
    return createSign("sha256")
      .update(payload)
      .sign({ key: this.privateKey, dsaEncoding: this.kind === "web" ? "ieee-p1363" : "der" })
      .toString("base64url");
  }
}
