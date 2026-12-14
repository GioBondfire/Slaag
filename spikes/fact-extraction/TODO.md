# Fact-extraction spike: TODO

## If the spike shows section chunking works better

- [ ] Refactor candidate extraction to run once per textbook section (from the confirmed index tree), not once per page.
  - Sections are usually 2–3 pages: send all of a section's page transcripts in one call, with no previous/next page context.
  - Start a section's extraction only when all of its pages are read. This also removes the current gap, where a page can be extracted before its neighbours are read and their transcripts go in empty (`packages/core/src/content/application/services/pipeline-steps.ts`, `submitExtraction`).
  - Each candidate still carries its own page version and region, so review screens and page records keep working per page.
  - Keep a path for re-extracting a single section after one page is corrected or replaced.

## Language in every request

- [ ] When the provider adapter is written, put the source's language (`language: source.language`, already in the page-reading and extraction task inputs) into every AI request, e.g. "Language: Afrikaans." next to the page image. The spike does this; the prompts themselves only say "Afrikaans or English".

## Page renderer (open)

- [ ] When a PDF page is a single embedded image, copy that JPEG out unchanged instead of re-rendering it; render only otherwise.
  - Note: PDFs re-saved with "Microsoft Print to PDF" cut each page into ~60–100 image strips, so those must be rendered.
