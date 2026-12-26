import { NotAuthorised } from "../../../shared/kernel/errors.js";
import type { Principal, RequestCredentials, SignInScope } from "../../domain/contract/principal.js";
import type { Deps } from "../deps.js";
import { userForProfile } from "../use-cases/sign-in/user-for-profile.js";

export interface Authentication {
  principal: Principal;
  /** Set-Cookie values to send back with the response: they extend a web sign-in in use. */
  responseCookies: string[];
}

const only = (principal: Principal): Authentication => ({ principal, responseCookies: [] });

/**
 * Credentials to principal, on every request. `expectedScope` is what the route serves, never what
 * the client says; a sign-in or token from anywhere else proves nothing here (I27, I48). A child's
 * access token is checked without a store lookup.
 */
export const authenticate =
  (deps: Deps) =>
  async (credentials: RequestCredentials, expectedScope: SignInScope): Promise<Authentication> => {
    const { childAccessToken, handOverToken } = credentials;
    const hasChildCredential = childAccessToken !== undefined || handOverToken !== undefined;
    const signedIn = await deps.signInProvider.authenticate(credentials.headers, expectedScope);
    if (signedIn && hasChildCredential) throw new NotAuthorised("error.auth.mixed_credentials");

    if (signedIn) {
      const { signIn, responseCookies } = signedIn;
      // Creates the User if a hook failed after the provider saved the profile (I62).
      const user = await userForProfile(deps, signIn.profileRef, signIn.scope);
      if (user.isErased) return only({ kind: "anonymous" });
      return {
        principal: { kind: "user", userId: user.id, method: signIn.method, authenticatedAt: signIn.authenticatedAt, signIn: { signInId: signIn.signInId, scope: signIn.scope } },
        responseCookies,
      };
    }
    if (!hasChildCredential || expectedScope.app === "backOffice") return only({ kind: "anonymous" });

    const brandId = expectedScope.brand;
    if (childAccessToken !== undefined) {
      const verified = await deps.tokens.verify(childAccessToken, { purpose: "childAccess", brandId });
      if (verified.valid) {
        const c = verified.claims;
        return only({ kind: "child", userId: c.childId, brandId, via: c.via, authenticatedAt: c.issuedAt, syncOnly: c.syncOnly });
      }
    }
    if (handOverToken !== undefined) {
      const verified = await deps.tokens.verify(handOverToken, { purpose: "handOver", brandId });
      if (verified.valid && verified.claims.app === expectedScope.app) {
        return only({ kind: "profilePicker", brandId, accountId: verified.claims.accountId, children: verified.claims.children });
      }
    }
    return only({ kind: "anonymous" });
  };
