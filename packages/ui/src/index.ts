// @slaag/ui: the only way product screens (apps/web) use Mantine. See the kitchen sink:
// design canvas › Kitchen sink UI, and `pnpm --filter @slaag/ui kitchen-sink` for the code version.
export { SlaagProvider, slaagTheme } from "./theme";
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
export * from "./icons";
