import type { AlertType } from "../../domain/contract/alert-types.js";

/** A keyed hash of an email address, the same for any spelling of its capitals. */
export interface AddressHasher {
  hash(address: string): string;
}

export interface UnsubscribeClaim {
  userId: string;
  brandId: string;
  alertType: AlertType;
}

/** Signed, not secret: whoever holds one can only stop that User's digest email in that brand (N32). */
export interface UnsubscribeTokens {
  sign(claim: UnsubscribeClaim): string;
  verify(token: string): UnsubscribeClaim | null;
}
