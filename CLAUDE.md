# Slaag — notes for AI-written code

## UI
- **Product UI uses `@slaag/ui` (web) and `:designsystem` (Android) components only.** Check the kitchen sink before adding a component: canvas page "Kitchen sink UI" (https://claude.ai/artifact/WaWrEGrcdCzBe9NqiDhK9G#page-ce0872714a29), `pnpm --filter @slaag/ui kitchen-sink`, or `android/designsystem/.../gallery/KitchenSinkGallery.kt`. If what you need is not there, add it to the design system and its kitchen sink first, not to a screen.
- `apps/web` and `apps/backoffice` import Mantine only through `@slaag/ui` (dependency-cruiser enforces this for both). The back office uses the parent register, and previews of learner content use the real child components. A staff-only component the web app lacks (data table, filters, pickers) goes into `@slaag/ui` with a kitchen-sink entry, not into the back office.
- Never write a colour or pixel value in app code: use CSS variables from `@slaag/brands/slaag.css`, or `BrandTokens` on Android. ESLint and stylelint (web app, back office, `packages/ui`) and detekt (Android) reject raw hex, `px`, `Color(0x…)` and `n.dp`/`n.sp`.
- Brand values live in `packages/brands/slaag.json` (the source of truth). After changing it, run `pnpm brands:build`. Never edit `packages/brands/dist/` or `BrandTokens.kt` by hand.
- Design changes go canvas → `slaag.json` → components → screenshots (see "Kitchen sink and the design-change flow" in DESIGN-BRIEF.md).
- UX rules that code must keep: a wrong answer is never red (the danger colour is only for real problems); tap targets are at least 56 px on child screens and 44 px on parent screens; with reduced motion on, every animation becomes a fast fade; copy never uses a pronoun for Snippie.

## Checks
`pnpm check` runs the typecheck, dependency rules, UI lint, brand contrast check and tests. Android: `gradle detekt` in `android/` (no Gradle wrapper yet; add one when the first app module lands).
