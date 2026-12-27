import type { Opens } from "../../domain/contract/opens.js";
import type { Notice } from "../../domain/notices/notice.js";
import { childNameOf } from "./child-name.js";
import { type LoadContent, NOT_TRUE } from "./content-loader.js";

const opensSession = (notice: Notice): Opens => ({ screen: "prepSession", reference: notice.need("sessionId") });

/** Only the latest revision of a prep session that still has to be done is worth a reminder (N31). */
export const sessionDueContent: LoadContent<"sessionDue"> = async (deps, notice) => {
  const sessionId = notice.need("sessionId");
  if (!(await deps.prep.isSessionDue(sessionId, notice.need("sessionRevision")))) return NOT_TRUE;
  const facts = await deps.prep.sessionFacts(sessionId);
  const childName = await childNameOf(deps, notice);
  if (!facts || childName === null) return NOT_TRUE;
  return { send: true, email: null, push: { childName, subject: facts.subject }, opens: opensSession(notice) };
};

export const sessionDueChildContent: LoadContent<"sessionDueChild"> = async (deps, notice) => {
  const loaded = await sessionDueContent(deps, notice);
  return loaded.send === true ? { ...loaded, push: { subject: loaded.push.subject } } : loaded;
};

/** Prep corrects a missed prep session that was done offline: then only "completed" is still true. */
export const sessionMissedContent: LoadContent<"sessionMissed"> = async (deps, notice) => {
  const facts = await deps.prep.sessionFacts(notice.need("sessionId"));
  const childName = await childNameOf(deps, notice);
  if (!facts || facts.completed || childName === null) return NOT_TRUE;
  const { subject, scheduledAt } = facts;
  return { send: true, email: { childName, subject, scheduledAt }, push: { childName, subject }, opens: opensSession(notice) };
};

export const sessionCompletedContent: LoadContent<"sessionCompleted"> = async (deps, notice) => {
  const facts = await deps.prep.sessionFacts(notice.need("sessionId"));
  const childName = await childNameOf(deps, notice);
  if (!facts?.completed || childName === null) return NOT_TRUE;
  const { at, scorePercent, weakTopics, nextStep } = facts.completed;
  const push = { childName, subject: facts.subject, scorePercent };
  return { send: true, email: { ...push, completedAt: at, weakTopics, nextStep }, push, opens: opensSession(notice) };
};

export const portionCompletedContent: LoadContent<"portionCompleted"> = async (deps, notice) => {
  const portionId = notice.need("portionId");
  const facts = await deps.prep.portionFacts(portionId);
  const childName = await childNameOf(deps, notice);
  if (!facts || childName === null) return NOT_TRUE;
  const { subject, title, masteryPercent, nextStep } = facts;
  const push = { childName, subject, title, masteryPercent };
  return { send: true, email: { ...push, nextStep }, push, opens: { screen: "portion", reference: portionId } };
};
