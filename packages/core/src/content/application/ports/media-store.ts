/** Who a media URL is for: staff (back office, any image) or learners (open material only). */
export type MediaAudience = "staff" | "learner";

/** Object storage for page images and crops (MediaStore port; R2 + CDN). Content-hashed refs. */
export interface MediaStore {
  put(content: Uint8Array, contentType: string): Promise<string>;
  urlFor(ref: string, audience: MediaAudience): Promise<string>;
  /** Crops a region (relative coordinates) out of a stored image; returns the crop's ref. */
  crop(imageRef: string, region: { x: number; y: number; width: number; height: number }): Promise<string>;
}
