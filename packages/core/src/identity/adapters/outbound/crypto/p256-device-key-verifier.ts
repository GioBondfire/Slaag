import { createPublicKey, type KeyObject, verify } from "node:crypto";
import type { DeviceKeyVerifier } from "../../../application/ports/security.js";
import type { DeviceKey } from "../../../domain/devices/device-key.js";

/**
 * ECDSA P-256 with SHA-256. The two platforms encode signatures differently: the Android Keystore
 * gives ASN.1 DER, a browser's WebCrypto the raw 64 bytes (r, s). Both are accepted.
 */
export const p256DeviceKeyVerifier: DeviceKeyVerifier = {
  isUsable: (key) => load(key) !== null,
  verify(key, payload, signature) {
    const publicKey = load(key);
    if (!publicKey || !/^[A-Za-z0-9_-]+$/.test(signature)) return false;
    const bytes = Buffer.from(signature, "base64url");
    const dsaEncoding = bytes.length === 64 ? "ieee-p1363" : "der";
    try {
      return verify("sha256", payload, { key: publicKey, dsaEncoding }, bytes);
    } catch {
      return false;
    }
  },
};

/** Null when the bytes are not a point on the curve. */
function load(key: DeviceKey): KeyObject | null {
  try {
    const k = createPublicKey({ key: Buffer.from(key, "base64url"), format: "der", type: "spki" });
    return k.asymmetricKeyType === "ec" && k.asymmetricKeyDetails?.namedCurve === "prime256v1" ? k : null;
  } catch {
    return null;
  }
}
