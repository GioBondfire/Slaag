/** The source document repository (Google Drive Shared Drive), by file ID and revision. */
export interface SourceRepository {
  fetch(fileId: string, revision: string): Promise<{ bytes: Uint8Array; contentType: string }>;
  revisionOf(fileId: string): Promise<string>;
}

/**
 * Renders a source PDF into page images, splitting photographed two-page spreads.
 * (Added in implementation: RenderPages needs it; see CONTENT-IMPLEMENTATION.md.)
 */
export interface PageRenderer {
  render(pdf: Uint8Array): Promise<{ fileIndex: number; spreadHalf: "left" | "right" | null; image: Uint8Array; contentType: string }[]>;
}
