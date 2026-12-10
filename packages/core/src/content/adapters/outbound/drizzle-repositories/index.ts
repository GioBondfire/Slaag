import type { Db } from "../../../../shared/adapters/drizzle/types.js";
import type { ContentRepositories } from "../../../application/ports/repositories.js";
import { drizzleCatalogueProjection } from "./catalogue-projection.js";
import {
  aiRoutingTableRepository,
  aiTaskRepository,
  factCandidateRepository,
  standardNodeCandidateRepository,
  standardNodeRepository,
  standardRepository,
} from "./ingestion.repositories.js";
import { generationRunRepository, problemReportRepository, reviewBatchRepository, reviewerModeRepository, spotCheckRepository, spotCheckTallyRepository } from "./review.repositories.js";
import {
  brandLicenceRepository,
  indexTreeRepository,
  pageRepository,
  pageVersionRepository,
  seriesRepository,
  sourceDocumentRepository,
  sourcePipelineRepository,
  uploadRepository,
} from "./sources.repositories.js";
import { anchorRepository, exhibitRepository, factRepository, linkSetRepository, questionRepository } from "./versioned.repositories.js";

/** Every Content repository bound to one Drizzle transaction (the UnitOfWork's `buildRepos`). */
export function contentRepositories(tx: Db): ContentRepositories {
  return {
    series: seriesRepository(tx),
    sourceDocuments: sourceDocumentRepository(tx),
    indexTrees: indexTreeRepository(tx),
    uploads: uploadRepository(tx),
    pages: pageRepository(tx),
    pageVersions: pageVersionRepository(tx),
    sourcePipelines: sourcePipelineRepository(tx),
    brandLicences: brandLicenceRepository(tx),
    standards: standardRepository(tx),
    standardNodes: standardNodeRepository(tx),
    standardNodeCandidates: standardNodeCandidateRepository(tx),
    factCandidates: factCandidateRepository(tx),
    aiTasks: aiTaskRepository(tx),
    aiRoutingTable: aiRoutingTableRepository(tx),
    facts: factRepository(tx),
    anchors: anchorRepository(tx),
    linkSets: linkSetRepository(tx),
    exhibits: exhibitRepository(tx),
    questions: questionRepository(tx),
    generationRuns: generationRunRepository(tx),
    reviewBatches: reviewBatchRepository(tx),
    reviewerModes: reviewerModeRepository(tx),
    spotChecks: spotCheckRepository(tx),
    spotCheckTallies: spotCheckTallyRepository(tx),
    problemReports: problemReportRepository(tx),
    catalogue: drizzleCatalogueProjection(tx),
  };
}
