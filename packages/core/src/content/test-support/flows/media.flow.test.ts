import { describe, expect, it } from "vitest";
import { Exhibit } from "../../domain/facts/exhibit.js";
import { contentHarness, curator, parent } from "../harness.js";
import { happyResponders, textbookWithIndex } from "./flow-fixtures.js";

/** Private and public media (R16). */
describe("media", () => {
  async function withExhibit() {
    const h = contentHarness(happyResponders());
    const { sourceDocumentId } = await textbookWithIndex(h);
    const crop = await h.media.putPrivate(new Uint8Array([1]), "image/png");
    const exhibit = Exhibit.record("exhibit_1", {
      sourceDocumentId,
      pageVersionId: "pv_1",
      region: { pageVersionId: "pv_1", x: 0, y: 0, width: 0.5, height: 0.5 },
      type: "diagram",
      caption: "Die plantsel",
      mediaRef: crop,
    });
    await h.uow.run(async (ctx) => ctx.repos.content.exhibits.save(exhibit));
    return { h, sourceDocumentId, crop };
  }

  it("publishes a crop only while its source is open, and unpublishes it when closed", async () => {
    const { h, sourceDocumentId, crop } = await withExhibit();
    expect(h.media.published.has(crop)).toBe(false); // a closed crop never gets a public copy
    await h.content.setSourceOpenness({ actor: curator, sourceDocumentId, openness: "open" });
    await h.settle();
    expect(h.media.published.has(crop)).toBe(true);
    await h.content.setSourceOpenness({ actor: curator, sourceDocumentId, openness: "closed" });
    await h.settle();
    expect(h.media.published.has(crop)).toBe(false);
  });

  it("gives staff a short-lived link and refuses everyone else", async () => {
    const { h, crop } = await withExhibit();
    const { url } = await h.content.queries.staffMediaUrl({ actor: curator, ref: crop });
    expect(h.media.open(url, h.clock.now())).toBe(true);
    h.clock.advance(11 * 60_000);
    expect(h.media.open(url, h.clock.now())).toBe(false);
    await expect(h.content.queries.staffMediaUrl({ actor: parent(), ref: crop })).rejects.toThrow();
  });
});
