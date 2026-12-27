import { importPKCS8, SignJWT } from "jose";

/** One Firebase project's service account, as Google's JSON file has it. */
export interface ServiceAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}
const TOKEN_ADDRESS = "https://oauth2.googleapis.com/token";
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const RENEW_BEFORE_MS = 5 * 60_000;

/** Google's short-lived access token for one service account, shared by all sends and renewed in time. */
export class GoogleAccess {
  private current: { token: Promise<string>; expiresAt: number } | null = null;
  constructor(
    private readonly account: ServiceAccount,
    private readonly fetcher: typeof fetch,
  ) {}

  token(signal: AbortSignal): Promise<string> {
    const now = Date.now();
    if (this.current && this.current.expiresAt - RENEW_BEFORE_MS > now) return this.current.token;
    const token = this.request(signal);
    const mine = { token, expiresAt: now + 3_600_000 };
    this.current = mine;
    token.catch(() => {
      if (this.current === mine) this.current = null;
    });
    return token;
  }
  forget(): void {
    this.current = null;
  }

  private async request(signal: AbortSignal): Promise<string> {
    const { clientEmail, privateKey } = this.account;
    const assertion = await new SignJWT({ scope: SCOPE })
      .setProtectedHeader({ alg: "RS256", typ: "JWT" })
      .setIssuer(clientEmail)
      .setAudience(TOKEN_ADDRESS)
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(await importPKCS8(privateKey, "RS256"));
    const response = await this.fetcher(TOKEN_ADDRESS, { method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }), signal });
    if (!response.ok) throw new Error(`Google's token service answered ${response.status}`);
    return ((await response.json()) as { access_token: string }).access_token;
  }
}
