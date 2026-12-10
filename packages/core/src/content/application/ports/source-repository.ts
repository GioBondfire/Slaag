/**
 * The source document repository (Google Drive Shared Drive), by file ID. Drive's revision history
 * is never relied on: Content checks the bytes against the checksum it recorded (R25).
 */
export interface SourceRepository {
  fetch(fileId: string): Promise<{ bytes: Uint8Array; contentType: string }>;
}

/**
 * Renders a source PDF into page images, splitting photographed two-page spreads.
 * (Added in implementation: RenderPages needs it; see CONTENT-IMPLEMENTATION.md.)
 */
export interface PageRenderer {
  render(pdf: Uint8Array): Promise<{ fileIndex: number; spreadHalf: "left" | "right" | null; image: Uint8Array; contentType: string }[]>;
}
