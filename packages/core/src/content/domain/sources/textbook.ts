/**
 * Textbook rules: a textbook covers all its editions; parents never choose one. Each upload may
 * carry a curator-only edition label; uploads without one belong to the main edition, against
 * which parents' page-range scopes resolve. A materially different edition is a separate textbook.
 */
export const MAIN_EDITION = null;
export type EditionLabel = string | null;

export const Textbook = {
  normaliseEditionLabel(label: string | null | undefined): EditionLabel {
    const l = label?.trim();
    return l ? l : MAIN_EDITION;
  },
  isMainEdition(label: EditionLabel): boolean {
    return label === MAIN_EDITION;
  },
};
