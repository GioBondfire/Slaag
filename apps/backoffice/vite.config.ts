import { paraglideVitePlugin } from "@inlang/paraglide-js";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  server: { port: 3001 },
  plugins: [
    // Messages live in packages/i18n; keep these options in step with the "i18n" script in package.json.
    // Staff use no language paths: the language comes from a cookie, else the base language (af).
    paraglideVitePlugin({
      project: "../../packages/i18n/project.inlang",
      outdir: "./src/paraglide",
      strategy: ["cookie", "baseLocale"],
      emitTsDeclarations: true,
    }),
    tanstackStart(),
    viteReact(),
  ],
});
