// Writes every email and push text with sample content, in every language, to dist/gallery/index.html:
// the kitchen sink for messages. Usage: pnpm --filter @slaag/notification-templates gallery
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { EmailContents, PushContents } from "../src/content-types.js";
import { renderEmail, renderPush } from "../src/index.js";
import { SAMPLE_EMAILS, SAMPLE_PUSHES, STAFF_EMAILS } from "../src/sample-contents.js";
import { LANGUAGES } from "../src/texts.js";

const escape = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const out = join(import.meta.dirname, "../dist/gallery");
mkdirSync(out, { recursive: true });

const parts: string[] = [];
for (const type of Object.keys(SAMPLE_EMAILS) as (keyof EmailContents)[]) {
  const staff = STAFF_EMAILS.includes(type);
  const digest = type === "weeklyDigest";
  const origin = "https://slaag.example";
  const cells = [];
  for (const language of LANGUAGES) {
    const links = { origin, opens: staff ? null : `${origin}/open/home`, settings: digest ? `${origin}/open/notificationSettings` : null, unsubscribe: digest ? `${origin}/unsubscribe#token=x` : null };
    const { subject, html, text } = await renderEmail(type, SAMPLE_EMAILS[type] as never, { brandId: staff ? null : "slaag", language, links });
    cells.push(`<td><b>${escape(subject)}</b><iframe srcdoc="${escape(html)}"></iframe><details><summary>text</summary><pre>${escape(text)}</pre></details></td>`);
  }
  parts.push(`<h2>${type}</h2><table><tr>${cells.join("")}</tr></table>`);
}
for (const type of Object.keys(SAMPLE_PUSHES) as (keyof PushContents)[]) {
  const cells = LANGUAGES.map((language) => {
    const { title, body } = renderPush(type, SAMPLE_PUSHES[type] as never, { brandId: "slaag", language });
    return `<td><b>${escape(title)}</b><br>${escape(body)}</td>`;
  });
  parts.push(`<h2>push: ${type}</h2><table><tr>${cells.join("")}</tr></table>`);
}
const file = join(out, "index.html");
writeFileSync(file, `<!doctype html><meta charset="utf-8"><title>Slaag messages</title><style>body{font-family:sans-serif}table{width:100%}td{width:50%;vertical-align:top}iframe{width:100%;height:32rem;border:0}pre{white-space:pre-wrap}</style>${parts.join("\n")}`);
console.log(`wrote ${file}`);
