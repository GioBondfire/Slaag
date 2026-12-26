import { generateKeyPairSync } from "node:crypto";
import { exportJWK, SignJWT } from "jose";
import { vi } from "vitest";

export interface GooglePerson {
  sub: string;
  email: string;
  emailVerified?: boolean;
  /** Seconds since 1970; left out when Google says nothing. */
  authTime?: number;
}

/** Google's token and key endpoints, answered in this process; every other address is refused. */
export async function fakeGoogle(clientId: string) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...(await exportJWK(publicKey)), kid: "g1", alg: "RS256", use: "sig" };
  const codes = new Map<string, string>();

  const idToken = (p: GooglePerson, claims: Record<string, unknown> = {}) =>
    new SignJWT({ email: p.email, email_verified: p.emailVerified ?? true, name: "Google Person", ...(p.authTime ? { auth_time: p.authTime } : {}), ...claims })
      .setProtectedHeader({ alg: "RS256", kid: "g1" })
      .setIssuer("https://accounts.google.com")
      .setAudience(clientId)
      .setSubject(p.sub)
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(privateKey);

  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url.startsWith("https://www.googleapis.com/oauth2/v3/certs")) return Response.json({ keys: [jwk] });
    if (url.startsWith("https://oauth2.googleapis.com/token")) {
      const code = new URLSearchParams(String(init?.body)).get("code") ?? "";
      const id_token = codes.get(code);
      codes.delete(code);
      return id_token ? Response.json({ access_token: "google-access", refresh_token: "google-refresh", id_token, token_type: "Bearer", expires_in: 3600 }) : Response.json({ error: "invalid_grant" }, { status: 400 });
    }
    throw new Error(`fake Google: unexpected request to ${url}`);
  });

  return {
    idToken,
    /** The person approves on Google's page: returns the path Google sends the browser back to. */
    async approve(authorizationUrl: string, person: GooglePerson): Promise<string> {
      const url = new URL(authorizationUrl);
      const code = crypto.randomUUID();
      codes.set(code, await idToken(person));
      const back = new URL(url.searchParams.get("redirect_uri") as string);
      return `${back.pathname}?${new URLSearchParams({ code, state: url.searchParams.get("state") as string })}`;
    },
  };
}
