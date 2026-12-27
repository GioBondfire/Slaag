import type { EmailContents, PushContents } from "@slaag/notification-templates/content-types";

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}
export interface EmailLinks {
  /** The brand's site, or the back office. */
  origin: string;
  /** Where the email's button goes, when the content brings no link of its own. */
  opens: string | null;
  settings: string | null;
  unsubscribe: string | null;
}

/** Texts come from here until Platform Config's `Messages` exists. */
export interface MessageRenderer {
  email<T extends keyof EmailContents>(type: T, content: EmailContents[T], to: { brandId: string | null; language: string; links: EmailLinks }): Promise<RenderedEmail>;
  push<T extends keyof PushContents>(type: T, content: PushContents[T], to: { brandId: string; language: string }): { title: string; body: string };
}
