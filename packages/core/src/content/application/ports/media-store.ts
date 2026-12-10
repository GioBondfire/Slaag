import type { Actor } from "../../../shared/kernel/actor.js";

/**
 * Object storage for uploads, page images and crops (MediaStore port; R2 + CDN), in two areas
 * (R16): a private area, never on the CDN, opened by staff through short-lived signed links; and a
 * public area behind the CDN, holding only open, approved exhibits. Content-hashed refs.
 */
export interface MediaStore {
  /** Stores bytes in the private area; returns the ref. */
  putPrivate(content: Uint8Array, contentType: string): Promise<string>;
  /** Crops a region (relative coordinates) out of a stored image into the private area; returns the crop's ref. */
  crop(imageRef: string, region: { x: number; y: number; width: number; height: number }): Promise<string>;
  /** A link valid for about 10 minutes; staff only (the adapter refuses anyone else). */
  signedStaffUrl(ref: string, actor: Actor): Promise<string>;
  /** Copies a private object to the public area (idempotent). */
  publish(ref: string): Promise<void>;
  /** Deletes the object from the public area and purges it from the CDN (idempotent). */
  unpublish(ref: string): Promise<void>;
  /** The public (CDN) URL a published object has; computed, no call out, so usable inside a transaction. */
  publicUrl(ref: string): string;
}
