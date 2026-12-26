import { type Actor, requireParentOf } from "../../../../shared/kernel/actor.js";
import { invariant, NotFound } from "../../../../shared/kernel/errors.js";
import { DeviceLinkCode } from "../../../domain/devices/device-link-code.js";
import { formatLinkCode, linkCodeDeepLink } from "../../../domain/devices/link-code.js";
import { commit, type Deps } from "../../deps.js";

export interface IssuedLinkCode {
  /** Shown as XXXX-XXXX. Returned once and never stored in plain text. */
  code: string;
  qrPayload: string;
  expiresAt: Date;
}

/** Any parent of the child: a new 15-minute code, replacing the child's live one (AC-A9, I16, I58). */
export const issueLinkCode =
  (deps: Deps) =>
  async (input: { actor: Actor; childId: string }): Promise<IssuedLinkCode> => {
    const { actor } = input;
    requireParentOf(actor, input.childId);
    const childId = input.childId as (typeof actor.children)[number];
    return deps.uow.run(async (ctx) => {
      const { users, linkCodes } = ctx.repos.identity;
      const child = await users.lock(childId);
      if (!child) throw new NotFound("User", childId);
      invariant(child.canBeLinked, "error.link_code.child_removed");
      const now = deps.clock.now();
      for (const previous of await linkCodes.openForChild(childId, actor.brandId)) {
        previous.supersede(now);
        await commit(ctx, linkCodes, previous);
      }
      const secret = deps.secrets.linkCode();
      const code = DeviceLinkCode.issue(
        { id: deps.ids.next("link_code"), codeHash: deps.hasher.hash("linkCode", secret), childId, brandId: actor.brandId, accountId: actor.accountId, issuedBy: actor.userId },
        now,
      );
      await commit(ctx, linkCodes, code);
      return { code: formatLinkCode(secret), qrPayload: linkCodeDeepLink(deps.brands.originOf(actor.brandId), secret), expiresAt: code.expiresAt };
    });
  };
