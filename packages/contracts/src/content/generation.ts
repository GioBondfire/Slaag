import { z } from "zod";
import { Basis, Id, PositionType, QuestionType, Urgency } from "./common.js";

export const FactSelection = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ready_for_questions"), sourceDocumentIds: z.array(Id) }),
  z.object({ kind: z.literal("approved_since"), since: z.union([z.literal("last_run"), z.coerce.date()]), sourceDocumentIds: z.array(Id) }),
  z.object({
    kind: z.literal("by_structure"),
    sourceDocumentIds: z.array(Id),
    indexNodeIds: z.array(Id).optional(),
    pageRanges: z.array(z.object({ sourceDocumentId: Id, from: z.number().int(), to: z.number().int() })).optional(),
  }),
  z.object({ kind: z.literal("hand_picked"), factIds: z.array(Id).min(1), sourceDocumentIds: z.array(Id).optional() }),
]);
export const GenerationOptions = z.object({
  countOverrides: z.record(z.string(), z.number().int().min(0)),
  types: z.array(QuestionType).min(1),
  basis: Basis,
  anchorPreference: z.object({ positionTypes: z.array(PositionType) }).optional(),
});
export const GenerationInput = z.object({
  selection: FactSelection,
  options: GenerationOptions,
  urgency: Urgency.optional(),
  mode: z.enum(["generate_more", "regenerate"]).optional(),
});
