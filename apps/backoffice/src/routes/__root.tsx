import "@mantine/core/styles.css";
import { AppShell, ColorSchemeScript, createTheme, Group, MantineProvider, Anchor as MLink, mantineHtmlProps, Title } from "@mantine/core";
import { slaagMantineTheme } from "@slaag/brands/slaag.mantine";
import { createRootRoute, type ErrorComponentProps, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ErrorNotice } from "../components/error-notice";

/**
 * The back office is stock Mantine with the brand primary colour only (DESIGN-BRIEF.md, "Back office").
 * The colour comes from the generated brand theme, so a brand change reaches staff screens too.
 */
const theme = createTheme({
  primaryColor: slaagMantineTheme.primaryColor,
  primaryShade: slaagMantineTheme.primaryShade,
  colors: { [slaagMantineTheme.primaryColor]: slaagMantineTheme.colors[slaagMantineTheme.primaryColor] },
});

export const Route = createRootRoute({
  head: () => ({ meta: [{ charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" }, { title: "Slaag · Back office" }] }),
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
      <MantineProvider theme={theme}>
        <AppShell header={{ height: 56 }} padding="md">
          <AppShell.Header>
            <Group h="100%" px="md" gap="lg">
              <Title order={4}>Slaag</Title>
              <MLink component={Link} to="/content/pipeline">
                Pyplyn
              </MLink>
              <MLink component={Link} to="/content/review">
                Hersieningsry
              </MLink>
              <MLink component={Link} to="/content/render-failures">
                Omskakelfoute
              </MLink>
            </Group>
          </AppShell.Header>
          <AppShell.Main>{children}</AppShell.Main>
        </AppShell>
      </MantineProvider>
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
