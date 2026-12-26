import { createHmac } from "node:crypto";
import type { HashPurpose, SecretHasher } from "../../../application/ports/security.js";

/** HMAC-SHA256 with a runtime secret: a leaked database can't be used to work codes out offline. */
export class HmacSecretHasher implements SecretHasher {
  constructor(private readonly key: Buffer) {
    if (key.length < 32) throw new Error("identity: the hashing key must be at least 32 bytes");
  }
  hash(purpose: HashPurpose, value: string): string {
    return createHmac("sha256", this.key).update(`${purpose}\0${value}`).digest("base64url");
  }
}
