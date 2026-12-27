import { render } from "@react-email/render";
import type { EmailContents } from "../content-types.js";
import { textsIn } from "../texts.js";
import { type EmailContext, type EmailDocument, EMAILS } from "./email-document.js";
import { EmailLayout, type LayoutTexts } from "./layout.js";
import { plainText } from "./plain-text.js";
import { tokensOf } from "./tokens.js";

export interface EmailLinks {
  origin: string;
  opens: string | null;
  /** Only for alerts the parent may switch off. */
  settings: string | null;
  /** Only for the digest. */
  unsubscribe: string | null;
}

/** Subject, HTML and plain text of one email. The result holds names and links: never log or store it. */
export async function renderEmail<T extends keyof EmailContents>(type: T, content: EmailContents[T], to: { brandId: string | null; language: string; links: EmailLinks }): Promise<{ subject: string; html: string; text: string }> {
  const { brandId, language, links } = to;
  const tokens = tokensOf(brandId);
  const texts = textsIn(language);
  const { t } = texts;
  const context: EmailContext = { ...texts, brandName: tokens.name, origin: links.origin, opens: links.opens };
  const document: EmailDocument = EMAILS[type](content, context);
  const layout: LayoutTexts = {
    language: texts.language,
    header: brandId === null ? t("notif_staff_header") : tokens.name,
    tagline: brandId === null ? null : t("notif_brand_line"),
    linkFallback: t("notif_link_fallback"),
    footer: [
      ...(brandId === null ? [{ text: t("notif_footer_staff"), href: null }] : []),
      ...(brandId !== null && links.settings === null ? [{ text: t("notif_footer_essential"), href: null }] : []),
      ...(links.settings === null ? [] : [{ text: t("notif_footer_settings"), href: links.settings }]),
      ...(links.unsubscribe === null ? [] : [{ text: t("notif_footer_unsubscribe"), href: links.unsubscribe }]),
    ],
  };
  // One line, whatever a name or title contains.
  const subject = document.subject.replace(/\s+/g, " ").trim();
  return { subject, html: await render(<EmailLayout document={{ ...document, subject }} texts={layout} tokens={tokens} />), text: plainText(document, layout) };
}
