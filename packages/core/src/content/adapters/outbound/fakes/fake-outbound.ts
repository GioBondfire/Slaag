import type { Actor } from "../../../../shared/kernel/actor.js";
import { NotAuthorised } from "../../../../shared/kernel/errors.js";
import type { MediaStore } from "../../../application/ports/media-store.js";
import type { PageRenderer, SourceRepository } from "../../../application/ports/source-repository.js";

/**
 * Media store keeping bytes in memory, with a private and a public area. Staff links carry an
 * expiry (10 minutes on the injected clock); `open(url, now)` refuses an expired one.
 */
export class InMemoryMediaStore implements MediaStore {
  readonly objects = new Map<string, { bytes: Uint8Array; contentType: string }>();
  readonly published = new Set<string>();
  private n = 0;
  constructor(private readonly now: () => Date = () => new Date()) {}
  async putPrivate(content: Uint8Array, contentType: string): Promise<string> {
    const ref = `media_${++this.n}`;
    this.objects.set(ref, { bytes: content, contentType });
    return ref;
  }
  async crop(imageRef: string, region: { x: number; y: number; width: number; height: number }): Promise<string> {
    const ref = `${imageRef}_crop_${region.x}_${region.y}`;
    this.objects.set(ref, { bytes: new Uint8Array(), contentType: "image/png" });
    return ref;
  }
  async signedStaffUrl(ref: string, actor: Actor): Promise<string> {
    if (actor.kind !== "staff") throw new NotAuthorised("error.media.staff_only");
    return `https://private.test/${ref}?expires=${this.now().getTime() + 10 * 60_000}`;
  }
  /** Whether a staff link still opens at `at`. */
  open(url: string, at: Date): boolean {
    const expires = Number(new URL(url).searchParams.get("expires"));
    return at.getTime() <= expires;
  }
  async publish(ref: string): Promise<void> {
    if (!this.objects.has(ref)) throw new Error(`media ${ref} not found`);
    this.published.add(ref);
  }
  async unpublish(ref: string): Promise<void> {
    this.published.delete(ref);
  }
  publicUrl(ref: string): string {
    return `https://cdn.test/${ref}`;
  }
}

/** Source repository with files registered by the test: fileId → page count and a content label. */
export class InMemorySourceRepository implements SourceRepository {
  readonly files = new Map<string, { label: string; pages: number }>();
  /** Simulates Drive being unreachable for the next `fetches` fetches. */
  unavailableFor = 0;
  /** Registers (or replaces, to simulate a file changed in Drive) a file's content. */
  add(fileId: string, pages: number, label = "v1"): void {
    this.files.set(fileId, { label, pages });
  }
  async fetch(fileId: string) {
    if (this.unavailableFor > 0) {
      this.unavailableFor--;
      throw new Error("Drive unavailable");
    }
    const f = this.files.get(fileId);
    if (!f) throw new Error(`file ${fileId} not found`);
    return { bytes: new TextEncoder().encode(`pages:${f.pages}:${f.label}`), contentType: "application/pdf" };
  }
}

/** Renders the fake PDF ("pages:N") into N single pages. */
export const fakePageRenderer: PageRenderer = {
  async render(pdf) {
    const n = Number(new TextDecoder().decode(pdf).split(":")[1] ?? 0);
    return Array.from({ length: n }, (_, i) => ({ fileIndex: i, spreadHalf: null, image: new Uint8Array([i]), contentType: "image/png" }));
  },
};

