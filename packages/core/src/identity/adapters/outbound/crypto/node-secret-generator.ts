import { randomBytes, randomInt } from "node:crypto";
import type { SecretGenerator } from "../../../application/ports/security.js";
import { LINK_CODE_ALPHABET, LINK_CODE_LENGTH } from "../../../domain/devices/link-code.js";

/** Node's cryptographically secure generator. `Math.random()` is banned in this context. */
export const nodeSecretGenerator: SecretGenerator = {
  linkCode: () => Array.from({ length: LINK_CODE_LENGTH }, () => LINK_CODE_ALPHABET[randomInt(LINK_CODE_ALPHABET.length)]).join(""),
  challenge: () => randomBytes(32).toString("base64url"),
};
