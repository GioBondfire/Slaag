import type { Principal, RequestCredentials, SignInScope } from "../domain/contract/principal.js";

/** For each app's request-context resolver. */
export interface IdentityForResolver {
  /**
   * Who a request comes from. `expectedScope` is what the route serves. Refuses a request that
   * carries a parent and a child credential at once (I53).
   */
  authenticate(credentials: RequestCredentials, expectedScope: SignInScope): Promise<{ principal: Principal; responseCookies: string[] }>;
}
