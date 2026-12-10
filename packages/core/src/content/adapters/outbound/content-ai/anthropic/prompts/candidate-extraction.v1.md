# Candidate extraction v1

From one page's transcript (with the neighbouring pages for context), extract the atomic facts a learner must know.

Each candidate: one canonical statement, one or two paraphrases in the same language, fact type, key terms, the verbatim source text, its position type and the textbook signal (margin keyword, bold term, heading, summary box, end-of-chapter question, body, enrichment), a proposed importance tier and weight, its region, and — if the text runs onto the next page — the region there. Propose links between candidates (elaborates, part_of with position, related) by candidate key.

Never invent facts that are not on the page. Return JSON only, matching the `candidate_extraction` schema.
