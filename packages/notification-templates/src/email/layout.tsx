import type { ReactNode } from "react";
import type { Block, EmailDocument } from "./email-document.js";
import type { EmailTokens } from "./tokens.js";

export interface LayoutTexts {
  language: string;
  /** The brand's name, or the back office. */
  header: string;
  tagline: string | null;
  linkFallback: string;
  footer: { text: string; href: string | null }[];
}

/**
 * The one layout, and the only styled code: tables and inline styles, which every mail program
 * understands. No remote images, so nothing is blocked and opening an email tells nobody.
 */
export function EmailLayout({ document, texts, tokens }: { document: EmailDocument; texts: LayoutTexts; tokens: EmailTokens }): ReactNode {
  const { color, type, space, radius, border, width } = tokens;
  const link = document.blocks.find((b) => b.kind === "button");
  return (
    <html lang={texts.language}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{document.subject}</title>
      </head>
      <body style={{ margin: 0, padding: 0, backgroundColor: color.page }}>
        <Table style={{ backgroundColor: color.page }}>
          <tr>
            <td align="center" style={{ padding: `${space.s6} ${space.s4}` }}>
              <Table style={{ maxWidth: width }}>
                <tr>
                  <td style={{ paddingBottom: space.s4, color: color.brand }}>
                    <span style={type.h3}>{texts.header}</span>
                    {texts.tagline ? <span style={{ ...type.small, color: color.muted, paddingLeft: space.s2 }}>{texts.tagline}</span> : null}
                  </td>
                </tr>
                <tr>
                  <td style={{ backgroundColor: color.surface, border: `${border} solid ${color.border}`, borderRadius: radius.card, padding: space.s6, color: color.text }}>
                    <h1 style={{ ...type.h1, margin: 0, paddingBottom: space.s4 }}>{document.subject}</h1>
                    {document.blocks.map((block, i) => (
                      <BlockView key={i} block={block} tokens={tokens} />
                    ))}
                    {link?.kind === "button" ? (
                      <p style={{ ...type.small, margin: 0, paddingTop: space.s4, color: color.muted }}>
                        {texts.linkFallback}
                        <br />
                        <a href={link.href} style={{ color: color.link, wordBreak: "break-all" }}>
                          {link.href}
                        </a>
                      </p>
                    ) : null}
                  </td>
                </tr>
                <tr>
                  <td style={{ paddingTop: space.s4, color: color.muted }}>
                    {texts.footer.map((line, i) => (
                      <p key={i} style={{ ...type.small, margin: 0, paddingBottom: space.s1 }}>
                        {line.href === null ? (
                          line.text
                        ) : (
                          <a href={line.href} style={{ color: color.link }}>
                            {line.text}
                          </a>
                        )}
                      </p>
                    ))}
                  </td>
                </tr>
              </Table>
            </td>
          </tr>
        </Table>
      </body>
    </html>
  );
}

function BlockView({ block, tokens }: { block: Block; tokens: EmailTokens }): ReactNode {
  const { color, type, space, radius, border, buttonPadding } = tokens;
  switch (block.kind) {
    case "text":
      return <p style={{ ...type.body, margin: 0, paddingBottom: space.s4 }}>{block.text}</p>;
    case "heading":
      return <h2 style={{ ...type.h3, margin: 0, paddingTop: space.s2, paddingBottom: space.s2 }}>{block.text}</h2>;
    case "figures":
      return (
        <Table style={{ marginBottom: space.s4 }}>
          {block.rows.map(([label, value], i) => (
            <tr key={i}>
              <td style={{ ...type.small, color: color.muted, padding: `${space.s2} ${space.s4} ${space.s2} 0`, borderBottom: `${border} solid ${color.border}` }}>{label}</td>
              <td align="right" style={{ ...type.body, padding: `${space.s2} 0`, borderBottom: `${border} solid ${color.border}` }}>
                {value}
              </td>
            </tr>
          ))}
        </Table>
      );
    case "button":
      return (
        <table role="presentation" cellPadding={0} cellSpacing={0} border={0} style={{ marginBottom: space.s4 }}>
          <tbody>
            <tr>
              <td style={{ backgroundColor: color.primary, borderRadius: radius.button }}>
                <a href={block.href} style={{ ...type.button, display: "inline-block", padding: buttonPadding, color: color.onPrimary, textDecoration: "none" }}>
                  {block.label}
                </a>
              </td>
            </tr>
          </tbody>
        </table>
      );
  }
}

function Table({ children, style }: { children: ReactNode; style: React.CSSProperties }): ReactNode {
  return (
    <table role="presentation" width="100%" cellPadding={0} cellSpacing={0} border={0} style={style}>
      <tbody>{children}</tbody>
    </table>
  );
}
