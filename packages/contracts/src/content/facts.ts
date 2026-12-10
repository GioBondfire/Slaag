import { z } from "zod";
import { AnchorChange, EditImpact, ExhibitType, FactCore, FactLink, Id } from "./common.js";

export const CandidateRef = z.object({ candidateId: Id });
export const ApproveCandidateInput = z.object({ candidateId: Id, edits: z.object({ core: FactCore.optional(), anchor: AnchorChange.optional() }).optional() });
export const RejectCandidateInput = z.object({ candidateId: Id, reason: z.string().min(1) });
export const EditCandidateInput = z.object({ candidateId: Id, core: FactCore.optional(), anchor: AnchorChange.optional() });
export const CombineCandidatesInput = z.object({ candidateIds: z.array(Id).min(2), core: FactCore });
export const RegenerateWithFeedbackInput = z.object({
  target: z.enum(["candidate", "fact", "question"]),
  id: Id,
  feedback: z.string().min(1),
  parts: z.array(z.string()),
});

export const EditFactCoreInput = z.object({ factId: Id, core: FactCore, feedback: z.string().optional() });
export const EditAnchorInput = z.object({ anchorId: Id, change: AnchorChange });
export const EditLinksInput = z.object({ factId: Id, links: z.array(FactLink) });
export const MergeFactsInput = z.object({ factIds: z.array(Id).min(2), core: FactCore, editImpact: EditImpact });
export const SplitFactInput = z.object({
  factId: Id,
  editImpact: EditImpact,
  parts: z.array(z.object({ core: FactCore, anchorIds: z.array(Id), links: z.array(FactLink) })).min(2),
});
export const RetireFactInput = z.object({ factId: Id, reason: z.string().min(1) });

export const EditExhibitInput = z.object({ exhibitId: Id, caption: z.string().optional(), type: ExhibitType.optional(), linkedFactIds: z.array(Id).optional() });
/** The image travels as base64 over HTTP; the server function decodes it to bytes. */
export const UploadExhibitAlternativeInput = z.object({
  exhibitId: Id,
  description: z.string().min(1),
  contentType: z.enum(["image/png", "image/jpeg", "image/webp", "image/svg+xml"]),
  imageBase64: z.string().min(1),
});

/** A short-lived staff link to a private image (R16). */
export const StaffMediaUrlInput = z.object({ ref: z.string().min(1) });
