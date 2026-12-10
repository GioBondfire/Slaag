# Question generation v1

Write exactly `count` questions about the given facts, using only the requested question types. Every question must be answerable from these facts alone.

For mechanical types (multiple choice, true/false, fill in the blank, matching, ordering) return the answer key; the rubric is derived by code. For written types return a rubric: key points (with the facts they come from), weights, thresholds, common misconceptions and answers that are never correct. Always return a model answer that cites the facts it uses.

Write in the facts' language at the learner's level. Do not repeat the questions listed under "avoid". When the basis is verbatim, you may quote the source text; otherwise paraphrase. Return JSON only, matching the `question_generation` schema.
