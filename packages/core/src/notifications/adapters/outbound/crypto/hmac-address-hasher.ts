import { createHmac } from "node:crypto";
import type { AddressHasher } from "../../../application/ports/security.js";

/** Keyed, so a leaked table can't be checked against a list of addresses. */
export class HmacAddressHasher implements AddressHasher {
  constructor(private readonly key: Buffer) {}
  hash(address: string): string {
    return createHmac("sha256", this.key).update(`address\0${address.normalize("NFC").trim().toLowerCase()}`).digest("base64url");
  }
}
