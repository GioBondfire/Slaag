import type { UserId } from "../../shared/kernel/actor.js";
import type { HandOverIssue } from "../domain/hand-over/hand-over-ref.js";
import type { HandOverFacts } from "../domain/hand-over/hand-over-validity.js";
import type { Deps } from "./deps.js";

/** Reads the live facts a hand-over depends on (I54, I55). Throws if Account can't answer. */
export async function handOverFacts(deps: Deps, issue: HandOverIssue, child: { childId: UserId; accountId: string; brandId: string }): Promise<HandOverFacts> {
  const { parent, childUser } = await deps.uow.run(async ({ repos }) => ({
    parent: await repos.identity.users.find(issue.parentUserId),
    childUser: await repos.identity.users.find(child.childId),
  }));
  return {
    parent: parent ? { signInsEndedAt: parent.signInsEndedAt, erased: parent.isErased } : null,
    child: childUser ? { erased: childUser.isErased } : null,
    parentSignInExists: await deps.signInProvider.signInExists(issue.signInId),
    parentOfAccountSince: await deps.account.parentSince(issue.parentUserId, child.accountId),
    childInAccount: (await deps.account.accountOfChild(child.childId, child.brandId)) === child.accountId,
  };
}
