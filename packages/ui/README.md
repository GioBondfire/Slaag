# @slaag/ui

The Slaag components for the web app (`apps/web`) and the back office (`apps/backoffice`), built on Mantine and the brand tokens in `@slaag/brands`.
Both apps may import Mantine only through this package.

- `SlaagProvider` wraps the app and loads the Mantine theme and the brand CSS variables.
- Components: `Button` (`register="child" | "parent"`), `AnswerChoice`, `FeedbackPanel`, `ReadinessPill`, `ProgressBar`, `ChildSummaryCard`, `Toast`, `Alert`, `TextField`, `SubjectChip`, `Tag` and `CreditsCounter`.
- Parent register and back office: `DataTable`, `SegmentedControl`, `TopBar` with `TopBarLink`, `AppFrame`, `PageHeader`, `Text` and `Logo`.
- Layout: `Stack` and `Group` (re-exported from Mantine; use spacing names such as `gap="lg"`, not numbers).
- Styles use only `var(--…)` tokens from `@slaag/brands/slaag.css`. Lint rejects hex colours and `px`.

## Kitchen sink
```bash
pnpm --filter @slaag/ui kitchen-sink
```
This opens http://localhost:3100. It shows the same sections as the canvas page "Kitchen sink UI" (https://claude.ai/artifact/WaWrEGrcdCzBe9NqiDhK9G#page-ce0872714a29). When `apps/web` exists, mount `@slaag/ui/kitchen-sink` at `/kitchen-sink` in development only.

The Android counterpart is `android/designsystem`. Keep both in step, and follow the design-change flow in DESIGN-BRIEF.md.
