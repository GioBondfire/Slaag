import { weekEnding } from "../../domain/notices/digest-week.js";
import { type LoadContent, NOT_TRUE } from "./content-loader.js";

/** One email per parent, covering all the account's children in this brand (N16, N28). */
export const digestContent: LoadContent<"weeklyDigest"> = async (deps, notice) => {
  const { accountId, brandId } = notice;
  if (accountId === null || brandId === null) return NOT_TRUE;
  const { from, to } = weekEnding(notice.need("digestWeekEndsAt"));
  const children = [];
  for (const { childId, ...figures } of await deps.prep.digestFigures(accountId, brandId, { from, to })) {
    const childName = await deps.account.firstNameOf(childId);
    if (childName !== null) children.push({ childName, ...figures });
  }
  if (children.length === 0) return NOT_TRUE;
  return { send: true, email: { children }, push: null, opens: { screen: "home", reference: null } };
};
