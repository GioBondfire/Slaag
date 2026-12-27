import { createHmac, timingSafeEqual } from "node:crypto";
import type { UnsubscribeClaim, UnsubscribeTokens } from "../../../application/ports/security.js";
import { ALERT_CATALOGUE } from "../../../domain/catalogue/alert-catalogue.js";
import type { AlertType } from "../../../domain/contract/alert-types.js";

/** `<claim>.<signature>`. It doesn't expire: an old digest's link must keep working (N32). */
export class HmacUnsubscribeTokens implements UnsubscribeTokens {
  constructor(private readonly key: Buffer) {}

  sign({ userId, brandId, alertType }: UnsubscribeClaim): string {
    const claim = Buffer.from(JSON.stringify([userId, brandId, alertType])).toString("base64url");
    return `${claim}.${this.signature(claim).toString("base64url")}`;
  }
  verify(token: string): UnsubscribeClaim | null {
    const [claim, signature, ...rest] = token.split(".");
    if (!claim || !signature || rest.length > 0) return null;
    const given = Buffer.from(signature, "base64url");
    const expected = this.signature(claim);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const [userId, brandId, alertType] = JSON.parse(Buffer.from(claim, "base64url").toString("utf8")) as [string, string, AlertType];
    // Only the digest can be stopped this way, also after a later change to what is signed.
    return ALERT_CATALOGUE[alertType]?.class === "digest" ? { userId, brandId, alertType } : null;
  }
  private signature(claim: string): Buffer {
    return createHmac("sha256", this.key).update(`unsubscribe\0${claim}`).digest();
  }
}
