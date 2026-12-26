import { importJWK, type JWK, type JWTPayload, jwtVerify, SignJWT } from "jose";
import type { Clock } from "../../../../shared/ports/clock.js";
import type { ChildVia, UserId } from "../../../../shared/kernel/actor.js";
import type { TokenSigner } from "../../../application/ports/security.js";
import type { ClaimsOf, SignedClaims, TokenVerification } from "../../../domain/tokens/signed-claims.js";
import { isKeyAccepted, type SigningKeyStatus } from "../../../domain/tokens/signing-key-policy.js";
import type { TokenPurpose } from "../../../domain/tokens/token-purpose.js";

/** One Ed25519 key of the set in the runtime secrets. Every key keeps its private half until removed. */
export interface SigningKey {
  id: string;
  status: SigningKeyStatus;
  privateJwk: JWK;
}

type Imported = Awaited<ReturnType<typeof importJWK>>;
interface LoadedKey {
  id: string;
  status: SigningKeyStatus;
  sign: Imported;
  verify: Imported;
}

const ISSUER = "slaag";

/** Ed25519 JWTs with a key ID and a purpose claim (I45, I65). Reads the key set once, at startup. */
export class JoseTokenSigner implements TokenSigner {
  private constructor(
    private readonly set: readonly LoadedKey[],
    private readonly current: LoadedKey,
    private readonly clock: Clock,
  ) {}

  /** Refuses to start without exactly one current key: nothing could be signed, or not predictably. */
  static async create(keys: readonly SigningKey[], clock: Clock): Promise<JoseTokenSigner> {
    if (new Set(keys.map((k) => k.id)).size !== keys.length) throw new Error("identity: two signing keys share an ID");
    const loaded = await Promise.all(
      keys.map(async ({ id, status, privateJwk }) => {
        if (privateJwk.kty !== "OKP" || privateJwk.crv !== "Ed25519" || !privateJwk.d || !privateJwk.x) throw new Error(`identity: signing key ${id} is not a private Ed25519 key`);
        return { id, status, sign: await importJWK(privateJwk, "EdDSA"), verify: await importJWK({ kty: "OKP", crv: "Ed25519", x: privateJwk.x }, "EdDSA") };
      }),
    );
    const current = loaded.filter((k) => k.status.state === "current");
    if (current.length !== 1) throw new Error(`identity: exactly one signing key must be current, found ${current.length}`);
    return new JoseTokenSigner(loaded, current[0] as LoadedKey, clock);
  }

  keys() {
    return this.set.map(({ id, status }) => ({ id, status }));
  }

  sign(claims: SignedClaims): Promise<string> {
    const jwt = new SignJWT(toPayload(claims)).setProtectedHeader({ alg: "EdDSA", kid: this.current.id }).setIssuer(ISSUER);
    // Rounded up, so a token is never valid for less than it says.
    if (claims.expiresAt) jwt.setExpirationTime(Math.ceil(claims.expiresAt.getTime() / 1000));
    return jwt.sign(this.current.sign);
  }

  async verify<P extends TokenPurpose>(token: string, expected: { purpose: P; brandId: string }): Promise<TokenVerification<P>> {
    const now = this.clock.now();
    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(
        token,
        (header) => {
          const key = this.set.find((k) => k.id === header.kid);
          if (!key || !isKeyAccepted(key.status, expected.purpose, now)) throw new Error("unknown or retired key");
          return key.verify;
        },
        { algorithms: ["EdDSA"], issuer: ISSUER, currentDate: now },
      ));
    } catch {
      return { valid: false };
    }
    if (payload.pur !== expected.purpose || payload.brd !== expected.brandId) return { valid: false };
    const claims = fromPayload(payload, expected.purpose);
    // An access token always runs out; only an Android hand-over may have no end.
    if (claims.expiresAt === null && !(claims.purpose === "handOver" && claims.app === "android")) return { valid: false };
    return { valid: true, claims: claims as ClaimsOf<P> };
  }
}

function toPayload(c: SignedClaims): JWTPayload {
  const common = { pur: c.purpose, brd: c.brandId, iam: c.issuedAt.getTime() };
  if (c.purpose === "childAccess") return { ...common, sub: c.childId, via: c.via, syn: c.syncOnly };
  return { ...common, sub: c.parentUserId, sid: c.signInId, acc: c.accountId, kids: c.children, app: c.app };
}

/** The signature was checked, so the shape is ours. */
function fromPayload(p: JWTPayload, purpose: TokenPurpose): Omit<SignedClaims, "expiresAt"> & { expiresAt: Date | null } & SignedClaims {
  const common = { brandId: p.brd as string, issuedAt: new Date(p.iam as number), expiresAt: p.exp === undefined ? null : new Date(p.exp * 1000) };
  const claims =
    purpose === "childAccess"
      ? { ...common, purpose, childId: p.sub as UserId, via: p.via as ChildVia, syncOnly: p.syn === true }
      : { ...common, purpose, parentUserId: p.sub as UserId, signInId: p.sid as string, accountId: p.acc as string, children: p.kids as UserId[], app: p.app as "web" | "android" };
  return claims as never;
}
