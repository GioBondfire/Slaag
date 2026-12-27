import type { LoadContent } from "./content-loader.js";

// IDs only, with a link to the back office: never a child's name or a family's address (§4.4).

export const usageLimitContent: LoadContent<"usageLimitReached"> = async (_deps, notice) => ({
  send: true,
  email: { limitKey: notice.need("limitKey"), subjectType: notice.need("limitSubjectType"), subjectId: notice.need("limitSubjectId") },
  push: null,
  opens: null,
});
export const contentBudgetContent: LoadContent<"contentBudgetReached"> = async (_deps, notice) => ({ send: true, email: { percent: notice.need("budgetPercent") }, push: null, opens: null });
export const sourcePausedContent: LoadContent<"sourcePipelinePaused"> = async (_deps, notice) => ({
  send: true,
  email: { sourceDocumentId: notice.need("sourceDocumentId") },
  push: null,
  opens: null,
});
export const questionHeldContent: LoadContent<"questionHeld"> = async (_deps, notice) => ({ send: true, email: { questionId: notice.need("questionId") }, push: null, opens: null });
