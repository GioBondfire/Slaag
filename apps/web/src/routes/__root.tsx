import { ColorSchemeScript, mantineHtmlProps, SlaagProvider } from "@slaag/ui";
import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";

/** The document only. Screens come with their designs (DESIGN-BRIEF.md). */
export const Route = createRootRoute({
  head: () => ({ meta: [{ charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" }, { title: m.web_document_title() }] }),
  component: () => (
    <html lang={getLocale()} {...mantineHtmlProps}>
      <head>
        <HeadContent />
        <ColorSchemeScript />
      </head>
      <body>
        <SlaagProvider>
          <Outlet />
        </SlaagProvider>
        <Scripts />
      </body>
    </html>
  ),
});
