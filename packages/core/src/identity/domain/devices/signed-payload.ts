/** What a device signs to sign its child in. Changing the order, label or encoding is a new version. */
export const SIGNED_PAYLOAD_VERSION = 1;
const LABEL = "slaag.device-sign-in";

/**
 * Version 1: label, version, challenge, link ID, brand, each as UTF-8 preceded by its length as a
 * 4-byte big-endian number. The lengths make the fields impossible to shift into one another.
 * Android, the browser and the server must agree: packages/contracts/test-fixtures/identity/.
 */
export function encodeSignedPayload(input: { version: number; challenge: string; linkId: string; brand: string }): Uint8Array | null {
  if (input.version !== SIGNED_PAYLOAD_VERSION) return null;
  const utf8 = new TextEncoder();
  const fields = [LABEL, String(input.version), input.challenge, input.linkId, input.brand].map((f) => utf8.encode(f));
  const out = new Uint8Array(fields.reduce((n, f) => n + 4 + f.length, 0));
  const view = new DataView(out.buffer);
  let at = 0;
  for (const f of fields) {
    view.setUint32(at, f.length);
    out.set(f, at + 4);
    at += 4 + f.length;
  }
  return out;
}
