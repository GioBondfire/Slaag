// Token lint for UI code (apps/web, apps/backoffice, packages/ui): colours and sizes come from the brand tokens
// (packages/brands/slaag.json → generated CSS variables and Mantine theme), never from literals.
// Run: pnpm lint:ui.
import tseslint from "typescript-eslint";

const HEX = String.raw`#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b`;
const PX = String.raw`(?:^|[^\w.-])\d+(?:\.\d+)?px\b`;
const RGB = String.raw`\b(?:rgba?|hsla?)\(`;
const message = "Use a brand token (a var(--…) CSS variable or a @slaag/ui component) instead of a raw colour or pixel value. See packages/brands/slaag.json.";

export default tseslint.config(
  { ignores: ["**/node_modules/**", "**/dist/**", "**/*.gen.ts", "**/paraglide/**"] },
  {
    files: ["apps/web/**/*.{ts,tsx}", "apps/backoffice/src/**/*.{ts,tsx}", "packages/ui/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    languageOptions: { parser: tseslint.parser, parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: {
      "no-restricted-syntax": [
        "error",
        { selector: `Literal[value=/${HEX}/]`, message },
        { selector: `TemplateElement[value.raw=/${HEX}/]`, message },
        { selector: `Literal[value=/${PX}/]`, message },
        { selector: `TemplateElement[value.raw=/${PX}/]`, message },
        { selector: `Literal[value=/${RGB}/]`, message },
        { selector: `TemplateElement[value.raw=/${RGB}/]`, message },
      ],
    },
  },
);
