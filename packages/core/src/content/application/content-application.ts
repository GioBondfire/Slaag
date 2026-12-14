import { SYSTEM } from "../../shared/kernel/actor.js";
import type { ContentAdapters } from "./deps.js";
import * as queries from "./queries/index.js";
import { regenerateWithFeedback, recordRegeneration } from "./use-cases/candidates/regenerate-with-feedback.js";
import { approveCandidateAsNewFactUseCase, acceptCandidateMatchUseCase, rejectCandidateUseCase, editCandidate, combineCandidates } from "./use-cases/candidates/resolve-candidate.js";
import { updateLiveCatalogue, rebuildLiveCatalogue } from "./use-cases/catalogue/live-catalogue.js";
import { editExhibit, syncExhibitMedia, uploadExhibitAlternative } from "./use-cases/exhibits/exhibit-use-cases.js";
import { recordExtraction } from "./use-cases/extraction/record-extraction.js";
import { recordMatchJudgement } from "./use-cases/extraction/record-match-judgement.js";
import { reextractPages } from "./use-cases/extraction/reextract-pages.js";
import { editFactCore, editAnchor, editLinks } from "./use-cases/facts/edit-items.js";
import { mergeFacts, splitFact, retireFact } from "./use-cases/facts/merge-split-retire.js";
import { recordGeneratedQuestions } from "./use-cases/generation/record-generated-questions.js";
import { previewGeneration, startGenerationRun } from "./use-cases/generation/start-generation-run.js";
import { assignPageNumber } from "./use-cases/intake/assign-page-number.js";
import { registerUpload } from "./use-cases/intake/register-upload.js";
import { renderPages } from "./use-cases/intake/render-pages.js";
import { placeAnchorManually } from "./use-cases/placement/place-anchor-manually.js";
import { placePages } from "./use-cases/placement/place-pages.js";
import { advancePipeline } from "./use-cases/reading/advance-pipeline.js";
import { collectAiResults } from "./use-cases/reading/collect-ai-results.js";
import { resumeSourcePipeline } from "./use-cases/reading/pause-resume-source-pipeline.js";
import { recordPageReading } from "./use-cases/reading/record-page-reading.js";
import { recordStepFailure } from "./use-cases/reading/record-step-failure.js";
import { retryFailedStep } from "./use-cases/reading/retry-failed-step.js";
import { runDueRetries } from "./use-cases/reading/run-due-retries.js";
import { retryRender } from "./use-cases/intake/retry-render.js";
import { setAiRoute, setShadowRoute } from "./use-cases/reading/set-ai-route.js";
import { resumeAiProvider } from "./use-cases/reading/resume-ai-provider.js";
import { reportProblem, resolveProblemReports } from "./use-cases/review/problem-reports.js";
import { recordAiReview } from "./use-cases/review/record-ai-review.js";
import { openReviewBatches, reviewSampledQuestion } from "./use-cases/review/review-batches.js";
import { reviewItemVersion, retireItem } from "./use-cases/review/review-item-version.js";
import { setReviewerMode, recordSpotCheck, setAutoApproval, releaseHold } from "./use-cases/review/reviewer-mode-and-spot-checks.js";
import { confirmIndexTree } from "./use-cases/sources/confirm-index-tree.js";
import { correctIndexTree } from "./use-cases/sources/correct-index-tree.js";
import { editSeries } from "./use-cases/sources/edit-series.js";
import { grantBrandContentLicence } from "./use-cases/sources/grant-brand-content-licence.js";
import { mapIndexNodesToStandard } from "./use-cases/sources/map-index-nodes-to-standard.js";
import { recordIndexProposal } from "./use-cases/sources/record-index-proposal.js";
import { registerSeries } from "./use-cases/sources/register-series.js";
import { registerSourceDocument } from "./use-cases/sources/register-source-document.js";
import { revokeBrandContentLicence } from "./use-cases/sources/revoke-brand-content-licence.js";
import { setSourceOpenness } from "./use-cases/sources/set-source-openness.js";
import { uploadTableOfContents } from "./use-cases/sources/upload-table-of-contents.js";
import { confirmStandardTree } from "./use-cases/standards/confirm-standard-tree.js";
import { recordStandardExtraction } from "./use-cases/standards/record-standard-extraction.js";
import { registerStandard } from "./use-cases/standards/register-standard.js";
import { uploadStandardDocument } from "./use-cases/standards/upload-standard-document.js";

/**
 * Content's use cases and queries bound to its outbound adapters (`deps.content`). The only thing
 * composition roots call; replacing it with a remote client is how Content would be split out.
 */
export function createContentApplication(deps: ContentAdapters) {
  const useCases = {
    regenerateWithFeedback: regenerateWithFeedback(deps),
    recordRegeneration: recordRegeneration(deps),
    approveCandidateAsNewFact: approveCandidateAsNewFactUseCase(deps),
    acceptCandidateMatch: acceptCandidateMatchUseCase(deps),
    rejectCandidate: rejectCandidateUseCase(deps),
    editCandidate: editCandidate(deps),
    combineCandidates: combineCandidates(deps),
    updateLiveCatalogue: updateLiveCatalogue(deps),
    rebuildLiveCatalogue: rebuildLiveCatalogue(deps),
    editExhibit: editExhibit(deps),
    uploadExhibitAlternative: uploadExhibitAlternative(deps),
    syncExhibitMedia: syncExhibitMedia(deps),
    recordExtraction: recordExtraction(deps),
    recordMatchJudgement: recordMatchJudgement(deps),
    reextractPages: reextractPages(deps),
    editFactCore: editFactCore(deps),
    editAnchor: editAnchor(deps),
    editLinks: editLinks(deps),
    mergeFacts: mergeFacts(deps),
    splitFact: splitFact(deps),
    retireFact: retireFact(deps),
    recordGeneratedQuestions: recordGeneratedQuestions(deps),
    previewGeneration: previewGeneration(deps),
    startGenerationRun: startGenerationRun(deps),
    assignPageNumber: assignPageNumber(deps),
    registerUpload: registerUpload(deps),
    renderPages: renderPages(deps),
    placeAnchorManually: placeAnchorManually(deps),
    placePages: placePages(deps),
    advancePipeline: advancePipeline(deps),
    resumeSourcePipeline: resumeSourcePipeline(deps),
    recordPageReading: recordPageReading(deps),
    recordStepFailure: recordStepFailure(deps),
    retryFailedStep: retryFailedStep(deps),
    runDueRetries: runDueRetries(deps),
    retryRender: retryRender(deps),
    setAiRoute: setAiRoute(deps),
    setShadowRoute: setShadowRoute(deps),
    resumeAiProvider: resumeAiProvider(deps),
    reportProblem: reportProblem(deps),
    resolveProblemReports: resolveProblemReports(deps),
    recordAiReview: recordAiReview(deps),
    openReviewBatches: openReviewBatches(deps),
    reviewSampledQuestion: reviewSampledQuestion(deps),
    reviewItemVersion: reviewItemVersion(deps),
    retireItem: retireItem(deps),
    setReviewerMode: setReviewerMode(deps),
    recordSpotCheck: recordSpotCheck(deps),
    setAutoApproval: setAutoApproval(deps),
    releaseHold: releaseHold(deps),
    confirmIndexTree: confirmIndexTree(deps),
    correctIndexTree: correctIndexTree(deps),
    editSeries: editSeries(deps),
    grantBrandContentLicence: grantBrandContentLicence(deps),
    mapIndexNodesToStandard: mapIndexNodesToStandard(deps),
    recordIndexProposal: recordIndexProposal(deps),
    registerSeries: registerSeries(deps),
    registerSourceDocument: registerSourceDocument(deps),
    revokeBrandContentLicence: revokeBrandContentLicence(deps),
    setSourceOpenness: setSourceOpenness(deps),
    uploadTableOfContents: uploadTableOfContents(deps),
    confirmStandardTree: confirmStandardTree(deps),
    recordStandardExtraction: recordStandardExtraction(deps),
    registerStandard: registerStandard(deps),
    uploadStandardDocument: uploadStandardDocument(deps),
  };

  const collector = { actor: SYSTEM("content-ai-collector") };
  const page = (record: (i: { actor: typeof collector.actor; aiTaskId: string }) => Promise<unknown>) => async (aiTaskId: string) =>
    (await record({ ...collector, aiTaskId })) ?? useCases.recordStepFailure({ ...collector, aiTaskId });
  const plain = (record: (i: { actor: typeof collector.actor; aiTaskId: string }) => Promise<unknown>) => (aiTaskId: string) => record({ ...collector, aiTaskId });

  /** Which Record… use case applies a collected result, per task kind. */
  const recorders = {
    index_proposal: plain(useCases.recordIndexProposal),
    page_reading: page(useCases.recordPageReading),
    candidate_extraction: page(useCases.recordExtraction),
    match_judgement: page(useCases.recordMatchJudgement),
    question_generation: plain(useCases.recordGeneratedQuestions),
    model_answer_check: plain(useCases.recordGeneratedQuestions),
    duplicate_question_check: plain(useCases.recordGeneratedQuestions),
    standard_extraction: plain(useCases.recordStandardExtraction),
    ai_review: plain(useCases.recordAiReview),
    regeneration: plain(useCases.recordRegeneration),
  };

  return {
    ...useCases,
    collectAiResults: collectAiResults(deps, recorders),
    queries: {
      pipelineStatus: queries.pipelineStatus(deps),
      reviewQueue: queries.reviewQueue(deps),
      workQueue: queries.workQueue(deps),
      coverage: queries.coverage(deps),
      spotCheckErrorRates: queries.spotCheckErrorRates(deps),
      routePerformance: queries.routePerformance(deps),
      aiProviderHolds: queries.aiProviderHolds(deps),
      staffMediaUrl: queries.staffMediaUrl(deps),
      generationRunLog: queries.generationRunLog(deps),
      itemHistory: queries.itemHistory(deps),
      traceability: queries.traceability(deps),
      brandContent: queries.brandContent(deps),
      exhibitsNeedingAlternatives: queries.exhibitsNeedingAlternatives(deps),
    },
    catalogue: queries.catalogueReads(deps),
    /** The published resolveScope, with licence and per-part coverage (R2). */
    resolveScope: queries.resolveScope(deps),
  };
}

export type ContentApplication = ReturnType<typeof createContentApplication>;
