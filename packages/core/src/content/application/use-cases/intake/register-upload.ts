import { type Actor, actorRef, requireCurator } from "../../../../shared/kernel/actor.js";
import { invariant } from "../../../../shared/kernel/errors.js";
import type { Urgency } from "../../../domain/questions/generation-run.js";
import { Textbook } from "../../../domain/sources/textbook.js";
import { Upload } from "../../../domain/sources/upload.js";
import { commit, type Deps } from "../../deps.js";
import { sha256Hex } from "../../services/checksum.js";

export interface RegisterUploadInput {
  actor: Actor;
  sourceDocumentId: string;
  sourceFileId: string;
  grade?: number | null;
  section?: string | null;
  pageRanges?: { from: number; to: number }[];
  editionLabel?: string | null;
  urgency?: Urgency;
}

/**
 * Registers a source file with its tags (AC-C3). The file is read once to record its SHA-256;
 * registering the same file with the same bytes again returns the existing upload (R25). If the
 * file's bytes changed since it was registered, the registration is refused and flagged: a
 * correction must be a new file. Rendering follows from UploadRegistered.
 */
export const registerUpload =
  (deps: Deps) =>
  async (input: RegisterUploadInput): Promise<{ uploadId: string; created: boolean }> => {
    requireCurator(input.actor);
    const checksum = await sha256Hex((await deps.sources.fetch(input.sourceFileId)).bytes);
    return deps.uow.run(async (ctx) => {
      const r = ctx.repos.content;
      const earlier = await r.uploads.listByFile(input.sourceFileId);
      const existing = earlier.find((u) => u.checksum === checksum);
      if (existing) return { uploadId: existing.id, created: false };
      invariant(earlier.length === 0, "error.upload.file_changed", { sourceFileId: input.sourceFileId });
      const doc = await r.sourceDocuments.load(input.sourceDocumentId);
      invariant(doc.type === "textbook" || input.editionLabel == null, "error.upload.edition_only_for_textbooks");
      const upload = Upload.register(deps.ids.next("upload"), {
        sourceDocumentId: doc.id,
        sourceFileId: input.sourceFileId,
        checksum,
        grade: input.grade ?? doc.grade,
        section: input.section ?? null,
        pageRanges: input.pageRanges ?? [],
        editionLabel: Textbook.normaliseEditionLabel(input.editionLabel),
        uploadedBy: actorRef(input.actor),
        uploadedAt: deps.clock.now(),
        urgency: input.urgency ?? "batch",
      });
      await commit(ctx, r.uploads, upload);
      return { uploadId: upload.id, created: true };
    });
  };
