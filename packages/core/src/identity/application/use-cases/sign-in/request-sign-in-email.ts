import type { SignInScope } from "../../../domain/sign-in/sign-in-scope.js";
import { scopeBrand } from "../../../domain/sign-in/sign-in-scope.js";
import type { Deps } from "../../deps.js";
import { queueEmail } from "../../email-outbox.js";
import type { EmailKind } from "../../ports/repositories.js";
import { userForProfile } from "./user-for-profile.js";

/** Provider hook, "send this email": the link waits encrypted; the event carries only its ID (I63). */
export const requestSignInEmail =
  (deps: Deps) =>
  async (input: {
    profileRef: string;
    kind: Extract<EmailKind, "verifyEmail" | "existingSignIn" | "googleSignIn" | "resetPassword">;
    link: string | null;
    scope: SignInScope;
    language: string;
  }): Promise<void> => {
    const profile = await deps.signInProvider.findProfile(input.profileRef);
    if (!profile) return;
    const user = await userForProfile(deps, input.profileRef, input.scope);
    if (user.isErased) return;
    await deps.uow.run((ctx) => queueEmail(deps, ctx, { kind: input.kind, userId: user.id, recipient: profile.email, link: input.link, brandId: scopeBrand(input.scope), language: input.language }));
  };
