import { ApproveCandidateInput, CandidateRef, CombineCandidatesInput, EditCandidateInput, RecordSpotCheckInput, RegenerateWithFeedbackInput, RejectCandidateInput, ReleaseHoldInput, ResolveProblemReportsInput, RetireItemInput, ReviewItemVersionInput, ReviewQueueInput, ReviewSampledQuestionInput, SetAutoApprovalInput, SetReviewerModeInput } from "@slaag/contracts/content";
import { createServerFn } from "@tanstack/react-start";
import { getDeps } from "../composition.js";
import { call } from "../errors.js";
import { staffAuth } from "../middleware/staff-auth.js";

// Content › review: one thin server function per use case or query. Each authenticates (staffAuth),
// validates the input shape (packages/contracts) and passes the actor on; the use case authorises.

export const reviewQueueFn = createServerFn({ method: "GET" })
  .middleware([staffAuth])
  .validator(ReviewQueueInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.queries.reviewQueue({ ...data, actor: context.actor })));

export const approveCandidateAsNewFactFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(ApproveCandidateInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.approveCandidateAsNewFact({ ...data, actor: context.actor })));

export const acceptCandidateMatchFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(CandidateRef)
  .handler(async ({ data, context }) => call(() => getDeps().content.acceptCandidateMatch({ ...data, actor: context.actor })));

export const rejectCandidateFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(RejectCandidateInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.rejectCandidate({ ...data, actor: context.actor })));

export const editCandidateFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(EditCandidateInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.editCandidate({ ...data, actor: context.actor })));

export const combineCandidatesFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(CombineCandidatesInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.combineCandidates({ ...data, actor: context.actor })));

export const regenerateWithFeedbackFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(RegenerateWithFeedbackInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.regenerateWithFeedback({ ...data, actor: context.actor })));

export const reviewItemVersionFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(ReviewItemVersionInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.reviewItemVersion({ ...data, actor: context.actor })));

export const reviewSampledQuestionFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(ReviewSampledQuestionInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.reviewSampledQuestion({ ...data, actor: context.actor })));

export const retireItemFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(RetireItemInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.retireItem({ ...data, actor: context.actor })));

export const setReviewerModeFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(SetReviewerModeInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.setReviewerMode({ ...data, actor: context.actor })));

export const recordSpotCheckFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(RecordSpotCheckInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.recordSpotCheck({ ...data, actor: context.actor })));

export const setAutoApprovalFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(SetAutoApprovalInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.setAutoApproval({ ...data, actor: context.actor })));

export const releaseHoldFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(ReleaseHoldInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.releaseHold({ ...data, actor: context.actor })));

export const resolveProblemReportsFn = createServerFn({ method: "POST" })
  .middleware([staffAuth])
  .validator(ResolveProblemReportsInput)
  .handler(async ({ data, context }) => call(() => getDeps().content.resolveProblemReports({ ...data, actor: context.actor })));
