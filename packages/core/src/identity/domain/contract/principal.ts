import type { ChildVia, UserId } from "../../../shared/kernel/actor.js";

/** Where a sign-in may be used: stamped when it is created, never changed (I48). */
export type SignInScope = { app: "web" | "android"; brand: string } | { app: "backOffice" };

/** What authentication proved about a request. Never what the User may do: use cases authorise. */
export type Principal =
  | { kind: "anonymous" }
  /** A parent or staff member. `signIn` is the private reference to this one sign-in. */
  | {
      kind: "user";
      userId: UserId;
      method: "password" | "google";
      authenticatedAt: Date;
      signIn: { signInId: string; scope: SignInScope };
    }
  /** A child, through a linked device or a parent's hand-over. */
  | {
      kind: "child";
      userId: UserId;
      brandId: string;
      via: ChildVia;
      authenticatedAt: Date;
      /** Issued while the account was suspended: good only for syncing earlier answers (I57). */
      syncOnly: boolean;
    }
  /** A handed-over app with no child picked yet: reaches only the profile picker (I55). */
  | { kind: "profilePicker"; brandId: string; accountId: string; children: readonly UserId[] };

/** The credentials of one request, as the edge read them. */
export interface RequestCredentials {
  /** The request's headers, for the sign-in provider (cookie on the web, bearer on Android). */
  headers: Headers;
  childAccessToken?: string | undefined;
  handOverToken?: string | undefined;
}
