import { AppFrame, ColorSchemeScript, Logo, mantineHtmlProps, SlaagProvider, TopBar, TopBarLink } from "@slaag/ui";
import { createRootRoute, type ErrorComponentProps, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ErrorNotice } from "../components/error-notice";
import { LanguageSwitcher } from "../components/language-switcher";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";

export const Route = createRootRoute({
  head: () => ({
    meta: [{ charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" }, { title: m.bo_document_title() }],
    // Brand typefaces (Lexend for headings, Nunito for text), as in the kitchen sink. Staff-only app, so Google Fonts is fine for now.
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Lexend:wght@300;400;600&family=Nunito:wght@400;600;700;800;900&display=swap" },
    ],
  }),
  component: () => (
    <Shell>
      <Outlet />
    </Shell>
  ),
  errorComponent: RootError,
});

/** A failure of the root route itself: the notice inside the shell. */
function RootError(props: ErrorComponentProps) {
  return (
    <Shell>
      <ErrorNotice {...props} />
    </Shell>
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <Document>
      <SlaagProvider>
        <AppFrame
          header={
            <TopBar logo={<Logo label={m.bo_brand()} />} navLabel={m.bo_nav_label()} end={<LanguageSwitcher />}>
              <TopBarLink component={Link} to="/content/pipeline">
                {m.bo_nav_pipeline()}
              </TopBarLink>
              <TopBarLink component={Link} to="/content/review">
                {m.bo_nav_review()}
              </TopBarLink>
              <TopBarLink component={Link} to="/content/render-failures">
                {m.bo_nav_render_failures()}
              </TopBarLink>
            </TopBar>
          }
        >
          {children}
        </AppFrame>
      </SlaagProvider>
    </Document>
  );
}

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang={getLocale()} {...mantineHtmlProps}>
      <head>
        <HeadContent />
        <ColorSchemeScript />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}
