import { SYSTEM } from "../../../../shared/kernel/actor.js";
import type { HandlerFactory } from "./types.js";

const actor = SYSTEM("content-pipeline");

/**
 * Pipeline progression through the outbox: UploadRegistered → RenderPages; PageVersionRendered,
 * PageVersionRead (readable) and CandidatesExtracted → the next step (AdvancePipeline).
 */
export const onPipelineProgress: HandlerFactory = (content) => ({
  UploadRegistered: [async (e) => void (await content.renderPages({ actor, uploadId: e.payload.uploadId }))],
  PageVersionRendered: [async (e) => void (await content.advancePipeline({ actor, pageVersionId: e.payload.pageVersionId }))],
  PageVersionRead: [
    async (e) => {
      if (e.payload.readable) await content.advancePipeline({ actor, pageVersionId: e.payload.pageVersionId });
    },
  ],
  CandidatesExtracted: [async (e) => void (await content.advancePipeline({ actor, pageVersionId: e.payload.pageVersionId }))],
});
