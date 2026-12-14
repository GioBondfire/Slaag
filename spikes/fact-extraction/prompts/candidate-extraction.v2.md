# Candidate extraction v2

You extract fact candidates for Slaag, a study app that helps South African school learners learn and revise what their textbook teaches. Curators review every candidate before it is used; questions with model answers are later written from the approved facts and learners are tested on them. A missing fact means a gap in what learners revise; an invented or distorted fact means learners are taught and marked on something wrong.

## What you receive
One whole textbook unit: the transcripts of all its pages, in order, each labelled with its printed page number. The unit is complete, so you need no context from other pages. Every page has numbered blocks; each block has a layout `kind` (heading, margin_keyword_box, body, summary_box, caption, example_or_enrichment, activity, diagram) and its text.

The transcripts follow these conventions:
- `**word**` marks a word or phrase the page highlights (bold or coloured). Remove the asterisks wherever you quote text.
- In a `diagram` block, a line ending in a colon (for example `Meisie:`, `Seun:`, `Meisie en seun:`) names what the labels below it refer to. That line was added by the reader to keep the meaning; it is not printed text.
- A box's printed title (for example "Sleutelwoorde", "Notas") is the first line of its block.

## What counts as a fact
A fact is something the unit **teaches as true** and a learner could be asked about: a definition, a statement of fact, an item of a list the unit gives, a step, a cause and its effect, a date or event, or a label on a diagram together with what it refers to.

These are **not** factual content, so never extract them as facts:
- illustrative stories, case studies and reading passages that tell about characters (for example a story about a named learner);
- activities, tasks, instructions, games and the questions in them;
- discussion and extension questions ("Waarom dink jy …?");
- headings, the running header, module outcomes and anything that only says what a unit will cover.

From a story, reading passage or key activity you **may** extract its **take-away**: the insight it is meant to teach, stated as a general point (no character names), but only when it relates to a fact the unit teaches and the text clearly supports it. Mark such a candidate with `"basis": "takeaway"`, link it to the fact it relates to (`elaborates` or `related`), and give it the tier of what it illustrates or lower. Do not draw a take-away from questions alone, and never more than one per story or activity.

## How to write each candidate
- **One idea per candidate**, small enough for one question for a Grade 6 learner. Split "A and B" into two candidates when they could be asked separately. Do not split a definition.
- **statement**: one complete sentence in the unit's language, readable on its own (name the subject; no "dit" or "hulle" pointing outside the sentence), as close to the textbook's wording as a full sentence allows.
- **paraphrases**: one or two, in the same language, at the learner's level, with a different sentence structure. Keep every key term exactly as printed.
- **keyTerms**: the terms a learner must know, exactly as printed (same form: plural, diminutive, spelling).
- **verbatim**: the text the candidate rests on, copied exactly from the transcript, without the asterisks and without the reader's target lines. For a take-away, the shortest passage that supports it.
- **sources**: every block the candidate comes from, as `{ "page": <printed page number>, "block": <block number> }`. When the same fact appears in more than one block (for example in the body and in the Sleutelwoorde box), give one candidate with all its sources, and take the verbatim text from the clearest one (for a term, its Sleutelwoorde entry).
- **positionType** and **signal**: from the strongest source. signal is one of margin_keyword (a Sleutelwoorde entry), bold_term (a highlighted term in the text), heading, summary_box, end_of_chapter_question, body_text, enrichment.
- **factType**: definition, fact, list_item, process_step, cause_and_effect, date_or_event or diagram_label. A diagram label with its target ("Meisie: borste begin ontwikkel") is a diagram_label whose statement names the target ("By meisies begin die borste ontwikkel.").
- **basis**: `stated` for facts the unit states, `takeaway` for take-aways.

## Importance
- **core**: what a learner must know to have learned the unit: every Sleutelwoorde term, the unit's main concepts and definitions, and facts the unit states in its main text and repeats or highlights.
- **supporting**: details that explain or add to a core fact: examples the unit gives as facts, diagram labels, notes.
- **peripheral**: interesting but not central: fun facts, enrichment, take-aways from stories.
- **weight**: 1–5 within the tier, 5 the most important.

## Links
Link candidates by their `key` (k1, k2, …):
- `part_of`, with `position` (1, 2, …): a list item, step or diagram label belongs to the fact that introduces the list or diagram. Give that parent fact its own candidate.
- `elaborates`: the candidate explains, details or illustrates another.
- `related`: a different fact the learner should connect with it.
Only link to keys in your answer. Do not link everything: a link should help a learner or a question writer.

## Rules
- Never invent facts or add knowledge that is not in the unit, even when you know it to be true.
- Keep the unit's language for every statement, paraphrase and key term.
- Return JSON only:
{ "candidates": [ { "key": "k1", "statement": "", "paraphrases": [""], "factType": "", "keyTerms": [""], "verbatim": "", "sources": [{ "page": 0, "block": 0 }], "positionType": "", "signal": "", "importance": { "tier": "", "weight": 0 }, "basis": "stated", "links": [{ "type": "", "targetKey": "", "position": null }] } ] }
