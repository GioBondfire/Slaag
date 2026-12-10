import { z } from "zod";
import { Id, IndexLevel, Openness, StandardNodeRef, Urgency } from "./common.js";

export const RegisterSeriesInput = z.object({ name: z.string().min(1), logoRef: z.string().nullable().optional(), notes: z.string().optional() });
export const EditSeriesInput = z.object({ seriesId: Id, name: z.string().min(1).optional(), logoRef: z.string().nullable().optional(), notes: z.string().optional() });
export const RegisterSourceDocumentInput = z.object({
  seriesId: Id,
  title: z.string().min(1),
  edition: z.string().nullable().optional(),
  isbn: z.string().nullable().optional(),
  grade: z.number().int(),
  subject: z.string().min(1),
  language: z.string().min(2).max(10),
  coverRef: z.string().nullable().optional(),
  openness: Openness,
});
export const SetSourceOpennessInput = z.object({ sourceDocumentId: Id, openness: Openness });
export const UploadTableOfContentsInput = z.object({ sourceDocumentId: Id, sourceFileId: Id, revision: z.string().min(1) });
const IndexNodeInput = z.object({
  id: Id.optional(),
  key: z.string().min(1),
  parentKey: z.string().nullable(),
  level: IndexLevel,
  title: z.string().min(1),
  pageFrom: z.number().int().nullable(),
  pageTo: z.number().int().nullable(),
  standardRefs: z.array(StandardNodeRef).optional(),
});
export const IndexTreeInput = z.object({ sourceDocumentId: Id, nodes: z.array(IndexNodeInput) });
export const MapIndexNodesToStandardInput = z.object({ sourceDocumentId: Id, mapping: z.record(z.string(), z.array(StandardNodeRef)) });
export const BrandLicenceInput = z.object({ brandId: Id, sourceDocumentId: Id });
export const SourceDocumentRef = z.object({ sourceDocumentId: Id });

export const RegisterUploadInput = z.object({
  sourceDocumentId: Id,
  sourceFileId: Id,
  revision: z.string().optional(),
  grade: z.number().int().nullable().optional(),
  section: z.string().nullable().optional(),
  pageRanges: z.array(z.object({ from: z.number().int(), to: z.number().int() })).optional(),
  editionLabel: z.string().nullable().optional(),
  urgency: Urgency.optional(),
});

export const RegisterStandardInput = z.object({ name: z.string().min(1), openness: Openness, levelNames: z.array(z.string().min(1)).min(1), mappingDepth: z.number().int().min(1) });
export const UploadStandardDocumentInput = z.object({
  standardId: Id,
  title: z.string().min(1),
  grade: z.number().int().nullable(),
  subject: z.string().min(1),
  language: z.string().min(2).max(10),
  sourceFileId: Id,
  revision: z.string().min(1),
});
export const ConfirmStandardTreeInput = z.object({
  sourceDocumentId: Id,
  decisions: z.array(
    z.object({
      candidateId: Id,
      action: z.enum(["create", "match", "reject"]),
      matchNodeId: Id.optional(),
      correctedText: z.object({ title: z.string(), description: z.string(), contentItems: z.array(z.string()) }).optional(),
    }),
  ),
});
