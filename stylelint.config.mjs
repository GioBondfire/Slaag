// Token lint for product UI stylesheets (apps/web, packages/ui): use the generated brand variables.
// Run: pnpm lint:ui. Generated files (packages/brands/dist) are where the values live, so they are not checked.
const message = "Use a brand token (var(--…)) from packages/brands/dist/<brand>.css instead of a raw value.";

export default {
  rules: {
    "color-no-hex": [true, { message }],
    "color-named": ["never", { message }],
    "function-disallowed-list": [["rgb", "rgba", "hsl", "hsla"], { message }],
    "unit-disallowed-list": [["px"], { message }],
  },
};
