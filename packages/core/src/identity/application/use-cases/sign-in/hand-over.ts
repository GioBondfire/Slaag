import { type Actor, requireParent } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import { IdentitySettings } from "../../../domain/identity-settings.js";
import { issueHandOver } from "../../../domain/hand-over/hand-over-token.js";
import type { Deps } from "../../deps.js";

/**
 * Parent: gives this app to the account's children (AC-A11). No child is picked; the app opens on
 * the profile picker (I55). In a browser the parent's sign-in stops here and now. An Android phone
 * without a screen lock can't lock the parent's token, so it asks for the same with `endParentSignIn`.
 */
export const handOver =
  (deps: Deps) =>
  async (input: { actor: Actor; endParentSignIn?: boolean }): Promise<{ handOverToken: string; expiresAt: Date | null; parentSignInEnded: boolean }> => {
    const { actor } = input;
    requireParent(actor);
    invariant(actor.children.length > 0, "error.hand_over.no_children");
    const now = deps.clock.now();
    const claims = issueHandOver(
      { parentUserId: actor.userId, signInId: actor.signInId, brandId: actor.brandId, accountId: actor.accountId, children: actor.children, app: actor.app },
      now,
    );
    const handOverToken = await deps.tokens.sign(claims);
    const parentSignInEnded = actor.app === "web" || input.endParentSignIn === true;
    if (parentSignInEnded) {
      const until = claims.expiresAt ?? new Date(now.getTime() + IdentitySettings.androidSignInLifetime);
      await deps.signInProvider.handSignInOver(actor.signInId, now, until);
    }
    return { handOverToken, expiresAt: claims.expiresAt, parentSignInEnded };
  };
