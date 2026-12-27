import { createVerify, X509Certificate } from "node:crypto";
import { z } from "zod";

const SnsMessage = z.object({
  Type: z.enum(["Notification", "SubscriptionConfirmation", "UnsubscribeConfirmation"]),
  MessageId: z.string(),
  TopicArn: z.string(),
  Message: z.string(),
  Subject: z.string().nullish(),
  Timestamp: z.string(),
  SignatureVersion: z.enum(["1", "2"]),
  Signature: z.string(),
  SigningCertURL: z.string(),
  SubscribeURL: z.string().optional(),
  Token: z.string().optional(),
});
export type SnsMessage = z.infer<typeof SnsMessage>;

export type FetchText = (url: string) => Promise<string>;

const SIGNED_FIELDS = {
  Notification: ["Message", "MessageId", "Subject", "Timestamp", "TopicArn", "Type"],
  SubscriptionConfirmation: ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"],
  UnsubscribeConfirmation: ["Message", "MessageId", "SubscribeURL", "Timestamp", "Token", "TopicArn", "Type"],
} as const;

/** Checks that a message is SNS's own and from one of our topics (N21). */
export class SnsVerifier {
  private readonly certificates = new Map<string, Promise<string>>();
  constructor(
    private readonly topics: readonly string[],
    private readonly fetchText: FetchText,
  ) {}

  async verified(raw: string): Promise<SnsMessage | null> {
    const parsed = SnsMessage.safeParse(json(raw));
    if (!parsed.success) return null;
    const message = parsed.data;
    // Our topics first: a message for any other never makes us fetch anything.
    if (!this.topics.includes(message.TopicArn) || !isSnsAddress(message.SigningCertURL, message.TopicArn, ".pem")) return null;
    const pem = await this.certificate(message.SigningCertURL);
    return signatureHolds(message, pem) ? message : null;
  }

  private async certificate(url: string): Promise<string> {
    let pem = this.certificates.get(url);
    if (!pem) {
      pem = this.fetchText(url);
      this.certificates.set(url, pem);
      pem.catch(() => this.certificates.delete(url));
    }
    return pem;
  }
}

/** Only SNS itself, in the topic's own region: the address is part of what an attacker controls. */
export function isSnsAddress(address: string, topicArn: string, pathEnd = ""): boolean {
  const url = URL.canParse(address) ? new URL(address) : null;
  const region = topicArn.split(":")[3];
  return url !== null && url.protocol === "https:" && url.port === "" && url.username === "" && url.hostname === `sns.${region}.amazonaws.com` && url.pathname.endsWith(pathEnd);
}

export function signedText(message: SnsMessage): string {
  return SIGNED_FIELDS[message.Type].flatMap((field) => (message[field] === undefined || message[field] === null ? [] : [`${field}\n${message[field]}\n`])).join("");
}

function signatureHolds(message: SnsMessage, pem: string): boolean {
  const certificate = new X509Certificate(pem);
  const now = Date.now();
  if (Date.parse(certificate.validFrom) > now || Date.parse(certificate.validTo) < now) return false;
  return createVerify(message.SignatureVersion === "1" ? "RSA-SHA1" : "RSA-SHA256")
    .update(signedText(message), "utf8")
    .verify(certificate.publicKey, message.Signature, "base64");
}

export function json(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
