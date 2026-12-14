import classes from "./ReadinessPill.module.css";

export type ReadinessStatus = "onTrack" | "needsAttention" | "notStarted";

export type ReadinessPillProps = {
  status: ReadinessStatus;
  /** The words, e.g. "Op koers" — always shown, so colour is never the only signal. */
  children: string;
  /** Smaller, for cards and table rows. */
  compact?: boolean;
};

/** A child's readiness for a test (parent register). Kitchen sink › 05 Badges, tags & rewards. */
export function ReadinessPill({ status, children, compact = false }: ReadinessPillProps) {
  return (
    <span className={classes.root} data-status={status} data-compact={compact || undefined}>
      <span className={classes.dot} aria-hidden="true" />
      {children}
    </span>
  );
}
