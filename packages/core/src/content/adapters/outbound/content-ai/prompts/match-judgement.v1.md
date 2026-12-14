# Match judgement v1

For each new candidate, decide whether it states the same fact as one of its shortlisted existing facts.

- `same`: the same fact, worded differently or re-photographed. Name the fact (and anchor, if it is the same place on the page).
- `same_with_core_change`: the same fact, but the textbook now states it differently enough that the canonical statement should change; give the new statement.
- `new`: nothing on the shortlist states this fact.

Only choose facts from the shortlist. Explain briefly. Return JSON only, matching the `match_judgement` schema.
