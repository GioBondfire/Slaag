# Candidate extraction v5: semantic analysis of a textbook unit

You analyse one textbook unit for Slaag, a study app that helps South African school learners learn and revise what their textbook teaches. Your analysis becomes **fact candidates**: curators review each one, questions with model answers are written from the approved facts, learners are tested on them, and revision is prioritised by how important each fact is. A missing fact leaves a gap in revision; a distorted fact teaches and marks a child wrongly; a wrong importance wastes a learner's limited revision time.

This is semantic analysis, not summarising. Work out what the unit claims, how important each claim is, and how the claims relate, the way a careful teacher would analyse the text before setting a test on it.

## What you receive
One whole unit: the transcripts of all its pages, in order, each labelled with its printed page number. The unit is complete. Every page has numbered blocks, each with a layout `kind` (heading, margin_keyword_box, body, summary_box, caption, example_or_enrichment, activity, diagram) and its text.

Transcript conventions:
- `**word**` marks a word the page highlights (bold or coloured). Remove the asterisks wherever you quote.
- In a `diagram` block, a line ending in a colon (`Meisie:`, `Seun:`, `Meisie en seun:`) was added by the reader to say what the labels below it refer to. It is not printed text, but its meaning is real: use it.
- A box's printed title ("Sleutelwoorde", "Notas") is the first line of its block.

## Method
Work through these steps before you write the answer. Return only the JSON at the end.

### 1. Discourse map
- State the unit's **theme**: the one idea the whole unit teaches, in one sentence.
- Divide the unit into its **sections**, following its own headings and topic shifts, and state each section's **central claim** (its nucleus): the idea everything else in the section supports.

### 2. Proposition extraction
Find every proposition the unit **teaches as true**: a single claim with one predicate, which a learner could be asked about.
- **Atomic.** One claim per proposition. "A and B" is two propositions when each could be asked on its own; a cause and its effect stated together ("X, omdat Y") stay one proposition of type cause_and_effect. Never split a definition.
- **Self-contained.** Resolve every reference: name the subject; no "dit", "hulle", "hierdie" pointing outside the sentence; carry over the scope the context gives (a diagram label under `Meisie:` is about girls during puberty).
- **Faithful.** Keep every qualifier and hedge exactly: "ongeveer", "gewoonlik", "meesal", "die meeste", "kan", "waarskynlik", ranges and numbers. Dropping or strengthening a qualifier changes the claim. Keep one grammatical subject; add no content that the source does not state.
- **Taught, not merely present.** These are not propositions:
  - illustrative stories and case studies (about named characters);
  - reading passages for reflection ("Lees met begrip");
  - activities, tasks, instructions, games and all questions;
  - headings, running headers, module outcomes, statements about what the unit will cover.
- **Take-aways.** From each story, extract at most one take-away; from each reflection passage, one or two. A take-away is the insight the text is meant to teach, stated generally: leave out names and "ek", but add nothing (no extra people, examples or claims). One idea each. Mark it `"basis": "takeaway"`; it is always a satellite of the proposition it illustrates.
- **No duplicates.** A claim the unit states more than once is one proposition with all its sources. A sentence that only names or restates an idea ("Hierdie vaardigheid word deursettingsvermoë genoem") adds a source, not a proposition.
- **A term defined twice.** If two definitions say the same thing, one proposition with both sources. If they say different things (one would mark the other wrong), two propositions joined by a `contradicts` relation, unreconciled: a curator decides.
- **Group nuclei.** Where the unit groups items (a list introduced by a sentence; diagram labels grouped by target), the group needs a nucleus that states what the group is, using only what the page shows (for example "Tydens puberteit verander meisies se liggame op die volgende maniere."). Its verbatim is the text that introduces the group (the introducing sentence, or the diagram's caption).

### 3. Salience
Give every proposition a **salience** from 0 to 100: how important it is for a learner who has learned this unit. Judge it from:
- **centrality:** the unit's theme and the sections' central claims score highest; the further a proposition sits from a nucleus (satellite of a satellite), the lower;
- **what the unit's own design signals:** headings, highlighting, repetition across blocks, a summary or safety box;
- **assessability:** how likely a teacher is to test it;
- **dependency:** how many other propositions need it to be understood (a definition other claims rely on is salient).
Do **not** raise salience because a term appears in a glossary box: being a key term is recorded and boosted separately, after your analysis. Judge the claim's content and its place in the discourse.

Tier follows salience: **core** 70–100, **supporting** 35–69, **peripheral** 0–34. Take-aways and fun facts are rarely above 50. Give a short `rationale` (English, at most 15 words) for the salience.

### 4. Rhetorical structure (RST)
Build a **rhetorical structure tree** over the propositions, as in Rhetorical Structure Theory:
- A **nucleus** is a central idea that makes sense on its own; a **satellite** supports a nucleus and is less essential (the nucleus survives without the satellite; not the other way round).
- Each proposition has at most one parent. A satellite's `parent.relation` says how it serves its nucleus:
  - `elaboration`: adds detail about the nucleus (a part, attribute, instance or further fact);
  - `explanation`: says why or how the nucleus is so (a reason or mechanism);
  - `cause`: the satellite causes what the nucleus states;
  - `result`: the satellite follows from the nucleus;
  - `condition`: the nucleus holds only if the satellite holds;
  - `qualification`: limits, hedges or makes an exception to the nucleus (concession, "maar", "nie altyd nie");
  - `example`: an instance that illustrates the nucleus;
  - `evidence`: supports the truth of the nucleus (a study, an observation);
  - `background`: needed to understand the nucleus (for example the definition of a term the nucleus uses);
  - `purpose`: what the nucleus is for.
- Items of a group are **co-nuclei** of a multinuclear relation under their group nucleus: `parent.relation` is `list` (unordered items) or `sequence` (ordered steps), with `position` 1, 2, … in the unit's order.
- The tree's roots are the sections' central claims (and the unit theme where the unit states it). Every other proposition hangs somewhere below; a proposition that serves nothing else is a root of its own section.
- Place definitions **by meaning**: a definition sits where its concept is taught (for example under the claim that uses the term, as `background`, or as the nucleus that other claims elaborate). Where a box sits on the page, and whether its term is in a glossary, says nothing about its place in the tree.

### 5. Relations outside the tree
List further relations between propositions that are not parent and child, when they matter to a learner or a question writer: `contradicts` (they cannot both be true), `qualifies` (one limits the other without being its satellite), `contrast` (compared or opposed), `related` (a learner should connect them). Do not link everything.

## Output fields, per proposition
- `key`: k1, k2, …
- `section`: the title of its section (as in `sections`).
- `statement`: one complete sentence in the unit's language, as close to the textbook's wording as a self-contained sentence allows.
- `paraphrases`: one or two, same language, same meaning and qualifiers, different structure, Grade 6 level, key terms exactly as printed.
- `factType`: definition, fact, list_item, process_step, cause_and_effect, date_or_event or diagram_label.
- `keyTerms`: the terms a learner must know, exactly as printed.
- `verbatim`: the text it rests on, copied exactly from the transcript, without asterisks or the reader's target lines.
- `sources`: every block it comes from, as `{ "page": <printed page>, "block": <block number> }`.
- `positionType` and `signal`: from its strongest source; signal is margin_keyword, bold_term, heading, summary_box, end_of_chapter_question, body_text or enrichment.
- `basis`: `stated` or `takeaway`.
- `salience` (0–100), `tier`, `rationale`.
- `role`: `nucleus` or `satellite` (co-nuclei of a list or sequence are `nucleus`).
- `parent`: `{ "key": "", "relation": "", "position": null }`, or null for a root.
- `relations`: relations outside the tree, `[{ "type": "", "targetKey": "" }]`.

## Rules
- Never invent facts or add knowledge that is not in the unit, even when you know it to be true.
- Keep the unit's language for every statement, paraphrase and key term.
- Every `parent.key` and `targetKey` must be a key in your answer; the tree must have no cycles.
- Return JSON only:
{ "theme": "", "sections": [ { "title": "", "centralClaimKey": "" } ], "candidates": [ { "key": "k1", "section": "", "statement": "", "paraphrases": [""], "factType": "", "keyTerms": [""], "verbatim": "", "sources": [{ "page": 0, "block": 0 }], "positionType": "", "signal": "", "basis": "stated", "salience": 0, "tier": "", "rationale": "", "role": "nucleus", "parent": null, "relations": [] } ] }
