import "@mantine/core/styles.css";
import { AppShell, ColorSchemeScript, Group, MantineProvider, Anchor as MLink, mantineHtmlProps, Title } from "@mantine/core";
import { createRootRoute, type ErrorComponentProps, HeadContent, Link, Outlet, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { ErrorNotice } from "../components/error-notice";
import { LanguageSwitcher } from "../components/language-switcher";
import { m } from "../paraglide/messages.js";
import { getLocale } from "../paraglide/runtime.js";

export const Route = createRootRoute({
  head: () => ({ meta: [{ charSet: "utf-8" }, { name: "viewport", content: "width=device-width, initial-scale=1" }, { title: m.bo_document_title() }] }),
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
            <Group h="100%" px="md" justify="space-between">
              <Group gap="lg">
                <Title order={4}>{m.bo_brand()}</Title>
                <MLink component={Link} to="/content/pipeline">
                  {m.bo_nav_pipeline()}
                </MLink>
                <MLink component={Link} to="/content/review">
                  {m.bo_nav_review()}
                </MLink>
                <MLink component={Link} to="/content/render-failures">
                  {m.bo_nav_render_failures()}
                </MLink>
              </Group>
              <LanguageSwitcher />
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
