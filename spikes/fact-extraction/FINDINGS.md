# Fact-extraction spike: findings

December 2026. Source: *Kollig op Lewensvaardighede Graad 6*, Module 1 (Afrikaans): Unit 1 (printed pages 3–5, puberty, body image and self-image) and Unit 2 (printed pages 6–7, cricket batting). All calls went through OpenRouter, pinned to Anthropic with data collection refused. Prices below are full price; the Batch API halves them.

The pages themselves are copyrighted and are not in the repository; only the scripts, prompts and profiles are.

## Decisions made

| Topic | Decision | Recorded in |
|---|---|---|
| Page reading model | Claude Sonnet 5.5 | `docs/TECH-STACK.md` |
| How pages are sent | One rendered page image per request; never the PDF | `docs/TECH-STACK.md` |
| Context in each request | The source's language, plus a per-series textbook profile after the prompt | `docs/TECH-STACK.md`, `TODO.md` |
| Extraction unit | One call per unit (usually 2–3 pages), no neighbouring pages, once all its pages are read | `docs/TECH-STACK.md`, `TODO.md` |
| Extraction method | Semantic analysis with Rhetorical Structure Theory (prompt v5) | `docs/TECH-STACK.md` |
| Extraction model | Claude Sonnet 5.5 | `docs/TECH-STACK.md` |
| Stories, activities, reflection passages | Not facts; take-aways only ("Lees met begrip": 1–2) | prompt v5, extraction profile |
| Key terms | Tagged by code; weight raised to 130% of the model's salience (40 → 52, max 100) | `docs/PRD.md` AC-C26, `extract_unit.py` |
| Page images | Private R2 bucket, as designed | already in `docs/TECH-STACK.md` |
| Original scans | Keep in colour at full resolution; make smaller working copies in the pipeline | `docs/TECH-STACK.md` |

## 1. The source PDFs

- **No text layer.** Both the table of contents and Module 1 are photos only, made by a phone scanner (ML Kit), one JPEG per page at roughly 200–265 dpi. Reading the page images is a required step.
- **Size comes from resolution, not colour.** Greyscale saved 0–5%; shrinking the long edge to 2000 px saved 55–65%. Colour is kept because coloured boxes signal importance.
- **"Microsoft Print to PDF" cuts each page into 58–101 image strips.** Such pages must be rendered rather than copied out, with one more round of JPEG compression. PDFsam keeps whatever the input holds. For test subsets, split the original scan instead.

## 2. Page reading

**Image size.** Every page image costs a fixed ~5,400 input tokens (~7,100 with prompt v3 and the profile), whatever its pixel size: the API scales it down. A page inside a PDF costs only ~1,900 tokens, so it is read at about a third of the resolution.

**Results, Unit 1 (3 pages):**

| Run | Cost per page | Errors found |
|---|---|---|
| Opus, prompt v1 | $0.077 | none |
| Sonnet, prompt v1 | $0.037 | "Kallig" for "Kollig"; "1" read as "I"; messy block labels |
| Haiku, prompt v1 | $0.0025 | "onvolmaaktheid" for "onvolmaakthede" (a key term); "Kallig"; diagram labels interleaved |
| Sonnet, v2 + profile | $0.036 | **none** |
| Haiku, v2 + profile | $0.003 | "grootties"; "verjaardag"; three words added to a keyword definition |
| Sonnet, v2 + profile, **whole unit as one PDF** | $0.040 | "onvolmaaktheid"; "gereedgemaak"; a lost "1" |

Unit 2 (large print, no glossary): Sonnet (one PDF) and Haiku v3 (one PDF) were both word-perfect; Sonnet v2 added "(geen etikette)" for unlabelled drawings, which prompt v3 forbids.

**What helped most:**
- A **textbook profile** (`profiles/kollig-lewensvaardighede-gr6.md`): the series' running header and footer, which side the margin column is on, each box type and its block kind, typeface traps (1 vs I, o vs a, "Kollig").
- Prompt v2/v3 rules: transcribe exactly and keep word forms; mark highlighted words `**like this**`; group diagram labels under what they point at (`Meisie:`, `Seun:`, `Meisie en seun:`); leave out footers and page numbers (the number goes in `printedPageNumber`); never add words of the model's own.

**Why not several images per request:** the low resolution came from the PDF route (the provider renders PDF pages itself, at about 120 dpi), not from sending several pages; it happened with Unit 2's 2-page PDF too. Several page *images* in one request would keep their resolution, but image tokens and output are the same per page either way, so it saves only request count. Decided 2026-12-17: one page image per request.

**Why not Haiku for reading:** its errors land in small print, i.e. keyword boxes and diagram labels, where the key terms are. The saving (~$165 per 10,000 pages) is less than the curator time to find them, and a wrong key term that AI review passes reaches learners.

## 3. Candidate extraction

Prompts `prompts/candidate-extraction.v2.md` to `v5.md`, all run on Sonnet's Unit 1 transcripts, one call per unit.

| Version | What changed | Result |
|---|---|---|
| v2 | Whole unit per call; page-labelled transcripts | 58 candidates, $0.18. Faithful, but 31 of 58 marked core; flat structure |
| v3 | Stories and activities give take-aways only; one idea per candidate; no added words | 61, $0.25. Tiers fixed (20 core), four take-aways |
| v4 | Group parents for diagram groups and lists; no duplicates | 62, $0.23. Diagram grouped into girls / boys / both; one take-away added "of broer" |
| **v5** | **Semantic analysis**: discourse map, propositions, salience with reasons, RST tree, relations outside the tree | **67, $0.32.** Judged very good |

**v5 method** (`prompts/candidate-extraction.v5.md`):
1. Discourse map: the unit's theme in one sentence, its sections and each section's central claim.
2. Atomic, self-contained propositions; qualifiers kept; take-aways from stories marked `basis: "takeaway"` and always satellites.
3. Salience 0–100 from centrality, the book's design signals, how testable it is and how much depends on it, with a reason of 15 words or fewer. The model is told not to boost glossary terms; code does that.
4. An RST tree: each proposition a nucleus or a satellite with a typed relation (elaboration, explanation, cause, result, condition, qualification, example, evidence, background, purpose); lists and sequences as numbered co-nuclei; definitions placed by meaning, not by which box they sit in.
5. Relations outside the tree: contradicts, qualifies, contrast, related.

**v5 on Unit 1, Sonnet:** theme and four sections with central claims; diagram grouped correctly; definitions sit under the concepts they define; four take-aways, none adding content; all quotes, sources and links valid. One small slip: "voorvoegsel" ("prefix") is not in the book.

**v5 cost:** 94% of it is output (11,600 reasoning tokens and 18,900 answer tokens for Unit 1). About $0.05 a page at batch rates, ~$540 per 10,000 pages. Possible savings if needed later: let code fill fields it can derive (tier, signal, position type), drop the reasons in production, lower the reasoning effort.

**Haiku on v5 (same input):** $0.023, 62 propositions, well-formed tree, 56 pairing with Sonnet's. But it:
- left out the key term *deursettingsvermoë*, its Notas fact and *herstel*;
- merged three listed points (tevrede, waardeer, aanvaar onvolmaakthede) into one fact;
- changed a take-away's meaning ("ondersteuning **van 'n voorbeeld**");
- left out the unit's opening section and ranked its main idea at 55 (Sonnet 85).

Missing content and shifted meaning are harder for a curator to catch than misread words, so Sonnet stays.

**Key-term rule:** applied by code (`extract_unit.py`, `apply_key_term_rule`). A candidate sourced from a Sleutelwoorde block is tagged `keyTerm`, and its weight becomes round(salience × 1.3), at most 100; the tier follows the weight (core 70–100, supporting 35–69, peripheral 0–34). On Unit 1 this keeps concept terms (puberteit, selfbeeld) at the top and plain word glosses (waardevol, sit aan) low but tagged, so the prep module can weigh the tag later.

## 4. Unit 2 (skills unit)

Page reading v3 with the profile, one image per page (Sonnet, $0.025 a page): both pages clean, no words of the model's own, the Uitbreiding, Aktiwiteit and Veiligheid boxes typed as the profile says.

v5 extraction on Sonnet ($0.11 for 2 pages, 3,900 reasoning tokens): **14 propositions**, three sections (batting and fielding games; batting skills; safety), no key terms (Unit 2 has no Sleutelwoorde box), no take-aways.

- **Right calls:** the Uitbreiding questions and the rules of the Activity 2.1 game gave no facts; the three ways to get a batter out became a numbered list; the umpire facts (Notas box) hang off "ways to get out" as elaboration; the safety rule is the most salient fact (82), as the profile says; batting game and fielding game are marked as a contrast.
- **One synthesised nucleus:** "Die korrekte kolfwerk bestaan uit die korrekte greep, houding en aksie" is not a sentence in the book; it is assembled from the three captions and the activity. It is a fair group nucleus, but it is the model's wording.
- **Visual-only content gives no facts.** The stance ("Die korrekte houding") is a captioned drawing with no text, so the stance has no fact, and the list numbers grip 1 and action 2 although the book's order is grip, stance, action. Skills taught by pictures need exhibit-based questions (an image with a question), not text facts.
- **Small unit, small output:** a skills unit with little text yields few facts. That is correct here, but it means the question bank for skills units depends more on exhibits and activities than on extraction.

## 5. Open questions

- **RST relations in the pipeline schema.** The domain has three link types (`elaborates`, `part_of`, `related`). v5 gives ten satellite relations and four cross-relations. Either add a `relation` field to links, or map them (list/sequence → `part_of`; satellites → `elaborates` with the relation kept; the rest → `related`).
- **AI review model.** Review was planned as Sonnet checking Opus. With Sonnet now extracting, a different reviewer (Opus) or at least a very different prompt is needed. Its prompt should check verbatim text and key terms against the page image.
- **Fields the schema lacks:** theme, section central claims, salience reason, take-away basis, key-term tag.
- **Profiles per series:** where they live, who writes them, and how the reading and extraction profiles are chosen for an upload.
- **Sample size.** Two units of one Afrikaans Life Skills book. A science or maths book (processes, diagrams, worked examples) and an English book should be tried before the pilot.

## Files

| File | Purpose |
|---|---|
| `read_pages.py` | Page reading, one image per call (`--prompt`, `--profile`) |
| `read_section.py` | Page reading with a whole PDF in one call (rejected approach) |
| `extract_unit.py` | Candidate extraction for one unit; applies the key-term rule (`--reapply` to re-run the rule only) |
| `render_tree.py`, `render_rst.py` | Review views for v2–v4 and v5 output |
| `compare_units.py` | Pairs two extraction results and compares coverage, salience and structure |
| `prompts/` | Page reading v2, v3; candidate extraction v2–v5 |
| `profiles/` | Kollig Life Skills Grade 6 profiles for reading and extraction |
| `TODO.md` | Pipeline changes to make if the spike's approach is adopted |
