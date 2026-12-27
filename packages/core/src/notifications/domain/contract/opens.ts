/**
 * What a tap or a link opens (N29): a screen and an opaque ID. It grants nothing; the screen asks for
 * access afresh every time it opens.
 */
export const SCREENS = ["test", "prepSession", "portion", "plan", "home", "account", "notificationSettings"] as const;
export interface Opens {
  screen: (typeof SCREENS)[number];
  reference: string | null;
}

/** The web address of the same screen; one entry route sends the reader on. */
export const webAddress = (origin: string, { screen, reference }: Opens): string => `${origin}/open/${screen}${reference === null ? "" : `/${encodeURIComponent(reference)}`}`;
