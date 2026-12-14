import classes from "./ProgressBar.module.css";

export type ProgressBarProps = {
  /** 0–100. */
  value: number;
  /** What the bar measures, for screen readers, e.g. "Hoe ver jy is". */
  label: string;
  register: "child" | "parent";
  /** progress: teal. reward: lime. The readiness tones match ReadinessPill. */
  tone?: "progress" | "reward" | "onTrack" | "needsAttention" | "notStarted";
};

/** Session progress (child, 16 px) or readiness meters (parent, 8 px). Kitchen sink › 06 Progress. */
export function ProgressBar({ value, label, register, tone = "progress" }: ProgressBarProps) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className={classes.track} data-register={register} data-tone={tone} role="progressbar" aria-label={label}
      aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
      <div className={classes.fill} style={{ width: `${v}%` }} />
    </div>
  );
}
