import { z } from "zod";
import { Id, SourceFilter } from "./common.js";

export const AssignPageNumberInput = z.object({ pageVersionId: Id, pageNumber: z.number().int().min(0) });
/** `confirm: false` returns the cost estimate; `true` resubmits. */
export const PageVersionsActionInput = z.object({ pageVersionIds: z.array(Id).min(1), confirm: z.boolean() });
/** One upload, e.g. to retry its failed render. */
export const UploadRef = z.object({ uploadId: Id });
export const PlaceAnchorManuallyInput = z.object({ target: z.object({ kind: z.enum(["candidate", "anchor"]), id: Id }), indexNodeId: Id });
export const PipelineStatusInput = z.object({ filter: SourceFilter });
export const WorkQueueInput = z.object({ filter: SourceFilter, queue: z.enum(["page_number", "unplaced", "rephoto"]) });
