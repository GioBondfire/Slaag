import "@mantine/core/styles.css";
import "@slaag/brands/slaag.css";
import { createTheme, MantineProvider } from "@mantine/core";
import { slaagMantineTheme } from "@slaag/brands/slaag.mantine";
import type { ReactNode } from "react";

/** Mantine's theme for the Slaag brand, generated from packages/brands/slaag.json. */
export const slaagTheme = createTheme(slaagMantineTheme);

/**
 * Wrap the web app in this. It loads the brand's CSS variables (colours, registers, component specs)
 * and gives Mantine the brand theme. A second brand passes its own theme and stylesheet.
 */
export function SlaagProvider({ children, theme = slaagTheme }: { children: ReactNode; theme?: ReturnType<typeof createTheme> }) {
  return <MantineProvider theme={theme}>{children}</MantineProvider>;
}

/** For the document head and <html> of a server-rendered app (TanStack Start): avoids a colour-scheme flash. */
export { ColorSchemeScript, mantineHtmlProps } from "@mantine/core";
