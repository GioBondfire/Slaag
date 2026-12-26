import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { p256DeviceKeyVerifier } from "../../adapters/outbound/crypto/p256-device-key-verifier.js";
import { parseDeviceKey } from "./device-key.js";
import { encodeSignedPayload } from "./signed-payload.js";

interface Sample {
  name: string;
  input: { version: number; challenge: string; linkId: string; brand: string };
  /** What the device signed, base64url; null when the format version is unknown. */
  payload: string | null;
  publicKey: string;
  signature: string;
  valid: boolean;
}

/** The samples every client is tested against too: packages/contracts/test-fixtures/identity/ (I65). */
describe("shared signing samples", () => {
  const { samples } = JSON.parse(readFileSync(new URL("../../../../../contracts/test-fixtures/identity/signed-payload-v1.json", import.meta.url), "utf8")) as { samples: Sample[] };
  it.each(samples)("server: $name", ({ input, payload, publicKey, signature, valid }) => {
    const encoded = encodeSignedPayload(input);
    expect(encoded && Buffer.from(encoded).toString("base64url")).toBe(payload);
    expect(encoded !== null && p256DeviceKeyVerifier.verify(parseDeviceKey(publicKey), encoded, signature)).toBe(valid);
  });
});
