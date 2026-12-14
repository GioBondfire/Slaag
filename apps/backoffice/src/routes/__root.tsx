import { AppFrame, ColorSchemeScript, Logo, mantineHtmlProps, SlaagProvider, TopBar, TopBarLink } from "@slaag/ui";
import { createRootRoute, type ErrorComponentProps, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ErrorNotice } from "../components/error-notice";

export const Route = createRootRoute({
  head: () => ({
    meta: [{ charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" }, { title: "Slaag · Back office" }],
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
            <TopBar logo={<Logo label="Slaag · Back office" />} navLabel="Back office">
              <TopBarLink component={Link} to="/content/pipeline">
                Pyplyn
              </TopBarLink>
              <TopBarLink component={Link} to="/content/review">
                Hersieningsry
              </TopBarLink>
              <TopBarLink component={Link} to="/content/render-failures">
                Omskakelfoute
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
    <html lang="af" {...mantineHtmlProps}>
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
