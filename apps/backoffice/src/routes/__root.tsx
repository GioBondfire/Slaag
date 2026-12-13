import "@mantine/core/styles.css";
import { AppShell, ColorSchemeScript, Group, MantineProvider, Anchor as MLink, mantineHtmlProps, Title } from "@mantine/core";
import { createRootRoute, type ErrorComponentProps, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ErrorNotice } from "../components/error-notice";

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
      <MantineProvider>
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
