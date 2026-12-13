import { z } from "zod";

/**
 * Shared value shapes for Content's HTTP contracts. These are the input shapes only: the use
 * cases still check every domain rule (contracts check form, not meaning).
 */
export const Id = z.string().min(1).max(200);
export const Openness = z.enum(["open", "closed"]);
export const Urgency = z.enum(["batch", "real_time"]);
export const Basis = z.enum(["paraphrase", "verbatim"]);
export const EditImpact = z.enum(["minor", "material"]);
export const ItemKind = z.enum(["fact_core", "anchor", "link_set", "question", "exhibit_alternative"]);
export const IndexLevel = z.enum(["term", "topic", "subtopic"]);
export const FactType = z.enum(["fact", "definition", "list_item", "process_step", "cause_and_effect", "date_or_event", "diagram_label"]);
export const LinkType = z.enum(["elaborates", "part_of", "related"]);
export const PositionType = z.enum(["margin_keyword_box", "body", "heading", "summary_box", "caption", "example_or_enrichment", "activity"]);
export const ImportanceTier = z.enum(["core", "supporting", "peripheral"]);
export const ImportanceSignal = z.enum(["heading", "summary_box", "margin_keyword", "bold_term", "end_of_chapter_question", "body_text", "enrichment"]);
export const QuestionType = z.enum([
  "multiple_choice",
  "true_false",
  "fill_in_blank",
  "matching",
  "ordering",
  "true_false_with_correction",
  "define_term",
  "missing_step",
  "why",
  "paragraph",
  "label_diagram",
]);
export const Difficulty = z.enum(["easy", "medium", "hard"]);
export const ExhibitType = z.enum(["diagram", "table", "chart_or_graph", "map", "photo", "illustration", "timeline", "other"]);
export const AiTaskKind = z.enum([
  "index_proposal",
  "page_reading",
  "candidate_extraction",
  "match_judgement",
  "question_generation",
  "model_answer_check",
  "duplicate_question_check",
  "standard_extraction",
  "standard_node_match",
  "ai_review",
  "regeneration",
]);

export const SourceFilter = z.object({ seriesId: Id.optional(), sourceDocumentId: Id.optional() });
export const StandardNodeRef = z.object({ standardId: Id, nodeId: Id });
const Box = { x: z.number().min(0).max(1), y: z.number().min(0).max(1), width: z.number().min(0).max(1), height: z.number().min(0).max(1) };
export const PageRegion = z.object({ pageVersionId: Id, ...Box, continuesOn: z.object({ pageVersionId: Id, ...Box }).optional() });

export const FactCore = z.object({
  canonicalStatement: z.string().min(1),
  paraphrases: z.array(z.string()),
  factType: FactType,
  keyTerms: z.array(z.string()),
});
export const FactLink = z.object({ type: LinkType, targetFactId: Id, position: z.number().int().optional() });
export const Importance = z.object({ tier: ImportanceTier, weight: z.number().int(), signal: ImportanceSignal.optional() });

/** A partial anchor edit (any field of the anchor content). */
export const AnchorChange = z
  .object({
    sourceDocumentId: Id,
    pageVersionIds: z.array(Id),
    pageNumbers: z.array(z.number().int()),
    editionLabel: z.string().nullable(),
    section: z.string().nullable(),
    region: PageRegion,
    verbatim: z.string(),
    indexNodeId: Id.nullable(),
    standardRefs: z.array(StandardNodeRef),
    standardOverride: z.boolean(),
    positionType: PositionType,
    importance: Importance,
  })
  .partial();

/**
 * Question content (question, model answer, rubric v1). The rubric's inner shape is checked by the
 * domain's RubricV1 schema in the use case; here it is accepted as an object with format version 1.
 */
export const QuestionContent = z.object({
  type: QuestionType,
  difficulty: Difficulty,
  factIds: z.array(Id).min(1),
  anchorIds: z.array(Id).min(1),
  basis: Basis,
  body: z.object({
    prompt: z.string().min(1),
    options: z.array(z.object({ id: z.string(), text: z.string() })).optional(),
    matchLeft: z.array(z.object({ id: z.string(), text: z.string() })).optional(),
    matchRight: z.array(z.object({ id: z.string(), text: z.string() })).optional(),
    orderItems: z.array(z.object({ id: z.string(), text: z.string() })).optional(),
    statement: z.string().optional(),
  }),
  modelAnswer: z.object({ text: z.string(), citedFactIds: z.array(Id) }),
  // biome-ignore lint: validated by the domain (RubricV1)
  rubric: z.looseObject({ formatVersion: z.literal(1), questionType: z.string() }) as z.ZodType<any>,
  exhibitId: Id.nullable(),
});
