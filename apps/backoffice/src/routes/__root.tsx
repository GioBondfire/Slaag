import "@mantine/core/styles.css";
import { AppShell, ColorSchemeScript, Group, MantineProvider, Anchor as MLink, Title } from "@mantine/core";
import { createRootRoute, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";

export const Route = createRootRoute({
  head: () => ({ meta: [{ charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" }, { title: "Slaag · Back office" }] }),
  component: () => (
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
            </Group>
          </AppShell.Header>
          <AppShell.Main>
            <Outlet />
          </AppShell.Main>
        </AppShell>
      </MantineProvider>
    </Document>
  ),
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="af">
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
