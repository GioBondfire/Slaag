/**
 * Question basis: paraphrase (default) or the anchor's verbatim text. Verbatim is allowed only
 * for anchors in open sources (AC-C14, O10).
 */
export type Basis = "paraphrase" | "verbatim";

export const BasisPolicy = {
  allowed(basis: Basis, sourceOpen: boolean): boolean {
    return basis === "paraphrase" || sourceOpen;
  },
  /** The basis actually used: a verbatim request on a closed source falls back to paraphrase. */
  effective(requested: Basis, sourceOpen: boolean): Basis {
    return BasisPolicy.allowed(requested, sourceOpen) ? requested : "paraphrase";
  },
};
