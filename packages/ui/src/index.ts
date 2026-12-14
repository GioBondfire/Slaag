/// <reference path="./css-modules.d.ts" />
// @slaag/ui: the only way product screens (apps/web, apps/backoffice) use Mantine. See the kitchen sink:
// design canvas › Kitchen sink UI, and `pnpm --filter @slaag/ui kitchen-sink` for the code version.
export { SlaagProvider, slaagTheme, ColorSchemeScript, mantineHtmlProps } from "./theme";
export { Stack, Group, type StackProps, type GroupProps } from "./layout";
export { Button, type ButtonProps, type ChildButtonVariant, type ParentButtonVariant } from "./button/Button";
export { AnswerChoice, type AnswerChoiceProps, type AnswerChoiceState } from "./answer-choice/AnswerChoice";
export { FeedbackPanel, type FeedbackPanelProps, type FeedbackKind } from "./feedback-panel/FeedbackPanel";
export { ReadinessPill, type ReadinessPillProps, type ReadinessStatus } from "./readiness-pill/ReadinessPill";
export { ProgressBar, type ProgressBarProps } from "./progress-bar/ProgressBar";
export { ChildSummaryCard, type ChildSummaryCardProps } from "./child-summary-card/ChildSummaryCard";
export { Toast, TOAST_DURATION_MS, type ToastProps } from "./toast/Toast";
export { SubjectChip, Tag, CreditsCounter, type TagTone } from "./chips/Chips";
export { Alert, type AlertProps, type AlertKind } from "./alert/Alert";
export { TextField, type TextFieldProps } from "./text-field/TextField";
export { DataTable, type DataTableColumn, type DataTableProps } from "./data-table/DataTable";
export { SegmentedControl, type SegmentedControlProps, type SegmentedOption } from "./segmented-control/SegmentedControl";
export { AppFrame, TopBar, TopBarLink } from "./top-bar/TopBar";
export { PageHeader } from "./page-header/PageHeader";
export { Text, type TextTone } from "./text/Text";
export { Logo } from "./logo/Logo";
export * from "./icons";
