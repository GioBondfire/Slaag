import type { Block, EmailDocument } from "./email-document.js";
import type { LayoutTexts } from "./layout.js";

/** The text version, from the same data as the HTML one. */
export function plainText({ subject, blocks }: EmailDocument, { header, footer }: LayoutTexts): string {
  const lines = [header, subject, ...blocks.map(blockText), "--", ...footer.map((l) => (l.href === null ? l.text : `${l.text}: ${l.href}`))];
  return `${lines.join("\n\n")}\n`;
}

function blockText(block: Block): string {
  switch (block.kind) {
    case "text":
    case "heading":
      return block.text;
    case "figures":
      return block.rows.map(([label, value]) => `${label}: ${value}`).join("\n");
    case "button":
      return `${block.label}:\n${block.href}`;
  }
}
