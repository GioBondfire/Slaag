/**
 * The browser's half of the device sign-in (I65): a P-256 key pair per link whose private key can't
 * be read out, and the versioned bytes it signs. The byte format is the server's
 * (packages/core/src/identity/domain/devices/signed-payload.ts); both are tested against
 * packages/contracts/test-fixtures/identity/signed-payload-v1.json.
 */
const LABEL = "slaag.device-sign-in";
const ALGORITHM = { name: "ECDSA", namedCurve: "P-256" } as const;

export function encodePayload(input: { version: number; challenge: string; linkId: string; brand: string }): Uint8Array<ArrayBuffer> | null {
  if (input.version !== 1) return null;
  const fields = [LABEL, String(input.version), input.challenge, input.linkId, input.brand].map((f) => new TextEncoder().encode(f));
  const out = new Uint8Array(fields.reduce((n, f) => n + 4 + f.length, 0));
  let at = 0;
  for (const f of fields) {
    new DataView(out.buffer).setUint32(at, f.length);
    out.set(f, at + 4);
    at += 4 + f.length;
  }
  return out;
}

export const newKeyPair = (): Promise<CryptoKeyPair> => crypto.subtle.generateKey(ALGORITHM, false, ["sign", "verify"]) as Promise<CryptoKeyPair>;

export const publicKeyText = async (keys: CryptoKeyPair): Promise<string> => base64url(new Uint8Array(await crypto.subtle.exportKey("spki", keys.publicKey)));

/** Null when the server uses a format this page doesn't know: reload to get the newer page. */
export async function signChallenge(keys: CryptoKeyPair, input: Parameters<typeof encodePayload>[0]): Promise<string | null> {
  const payload = encodePayload(input);
  return payload && base64url(new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, keys.privateKey, payload)));
}

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
