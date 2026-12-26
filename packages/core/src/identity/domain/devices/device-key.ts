import { invariant } from "../../../shared/kernel/errors.js";

/** A device's ECDSA P-256 public key: SPKI DER, base64url without padding. */
export type DeviceKey = string & { readonly __brand: "DeviceKey" };

/** The fixed start of every uncompressed P-256 key in SPKI form (26 bytes, then 0x04 and the point). */
const P256_SPKI_PREFIX = "3059301306072a8648ce3d020106082a8648ce3d03010703420004";

/** Checks the shape only; the verifier adapter rejects points that are not on the curve. */
export function parseDeviceKey(raw: string): DeviceKey {
  invariant(/^[A-Za-z0-9_-]{122}$/.test(raw), "error.device.key_invalid");
  const bytes = Uint8Array.from(atob(raw.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0));
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
  invariant(bytes.length === 91 && hex.startsWith(P256_SPKI_PREFIX), "error.device.key_invalid");
  return raw as DeviceKey;
}
