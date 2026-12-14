// Dev-only kitchen sink: `pnpm --filter @slaag/ui kitchen-sink`. Not part of any production build.
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname,
  server: { port: 3100 },
  plugins: [viteReact()],
});
