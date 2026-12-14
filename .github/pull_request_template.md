## What and why

## UI checklist
_Delete this section if the PR changes no UI._
- [ ] Built only from `@slaag/ui` (web) or `:designsystem` (Android) components; no raw colours or pixel values.
- [ ] Kitchen-sink section(s) this touches (01 Foundations … 12 Brand assets):
- [ ] If a component or token changed: the canvas was changed first, `slaag.json` updated and `pnpm brands:build` run, and the web and Android kitchen sinks match the canvas.
- [ ] Screenshots or snapshots attached and reviewed (before and after).
- [ ] Child screens: wrong answers are not red, tap targets are at least 56 px, and reduced motion works.

## Checks
- [ ] `pnpm check` passes
